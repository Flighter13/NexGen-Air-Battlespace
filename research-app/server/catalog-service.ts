import { sourceSchema, entitySchema, networkSchema, locationSchema, relationshipSchema, packageSchema, scenarioSchema, groupSchema, validateCatalog, type Catalog } from '../src/data/schema.ts';

export const repo = 'Flighter13/NexGen-Air-Battlespace';
export const branch = 'main';
export const schemas = { sources:sourceSchema, entities:entitySchema, networks:networkSchema, locations:locationSchema, relationships:relationshipSchema, packages:packageSchema, scenarios:scenarioSchema, groups:groupSchema };
export type Collection = keyof typeof schemas;
export class PublishError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
export const pathPattern = /^research-app\/data\/(sources|entities|networks|locations|relationships|packages|scenarios|groups)\/[A-Za-z0-9_-]+\.json$/;
const safeId = /^[a-z0-9][a-z0-9_-]{0,120}$/;

export function readCatalog(files: Iterable<[string,string]>) {
  const catalog = Object.fromEntries(Object.keys(schemas).map(c=>[c,[]])) as unknown as Catalog;
  const paths = new Map<string,string>();
  for (const [path, text] of files) {
    if(!pathPattern.test(path)) throw new PublishError(422,'Unexpected catalog file path.');
    const collection=path.split('/')[2] as Collection;
    let value: unknown;
    try { value=JSON.parse(text); } catch {throw new PublishError(422,'Published catalog contains invalid JSON: '+path);}
    const result=schemas[collection].safeParse(value);
    if(!result.success)throw new PublishError(422,'Published record is invalid: '+path);
    const key=collection+'/'+result.data.id;
    if(paths.has(key))throw new PublishError(422,'Published catalog has duplicate IDs.');
    paths.set(key,path);
    (catalog[collection] as Array<{id:string}>).push(result.data);
  }
  const errors=validateCatalog(catalog);
  if(!catalog.scenarios.length||errors.length)throw new PublishError(422,'Published catalog failed validation: '+errors.join('; '));
  return {catalog,paths};
}
function stable(value: unknown): string {
  if (Array.isArray(value)) return '['+value.map(stable).join(',')+']';
  if(value && typeof value==='object')return '{'+Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,v])=>JSON.stringify(key)+':'+stable(v)).join(',')+'}';
  return JSON.stringify(value) ?? 'null';
}
export type Snapshot=ReturnType<typeof readCatalog>;
export function prepareChange(snapshot: Snapshot, input: unknown) {
  if(!input||typeof input!=='object'||Array.isArray(input))throw new PublishError(400,'Expected a change object.');
  const { collection, baseId, base, record }=input as {collection?:unknown;baseId?:unknown;base?:unknown;record?:unknown};
  if(typeof collection!=='string'||!Object.hasOwn(schemas,collection))throw new PublishError(400,'Unknown collection.');
  const c=collection as Collection;
  const parsed=schemas[c].safeParse(record);
  if(!parsed.success)throw new PublishError(422,parsed.error.issues.map(i=>i.path.join('.')+': '+i.message).join('; '));
  const value=parsed.data;
  if(!safeId.test(value.id))throw new PublishError(422,'Invalid record ID.');
  const key=c+'/'+value.id;
  const existing=snapshot.catalog[c].find(r=>r.id===value.id);
  if(baseId===null){
    if(base!==null)throw new PublishError(400,'A new record must have no base record.');
    if(existing)throw new PublishError(409,'A record with this ID is already published. Refresh and review the current record.');
  } else {
    if(typeof baseId!=='string'||baseId!==value.id||!existing)throw new PublishError(409,'The original record is unavailable or its identifier changed.');
    const original=schemas[c].safeParse(base);
    if(!original.success||stable(original.data)!==stable(existing))throw new PublishError(409,'This record changed on GitHub since the draft was opened. Export your draft, refresh, and review the latest record.');
  }
  const path=snapshot.paths.get(key) ?? ('research-app/data/'+c+'/'+value.id+'.json');
  if(!pathPattern.test(path))throw new PublishError(400,'Invalid catalog path.');
  if(!existing && [...snapshot.paths.values()].some(p=>p.toLowerCase()===path.toLowerCase()))throw new PublishError(409,'Filename already belongs to another record.');
  const next=structuredClone(snapshot.catalog);
  const records=next[c] as Array<{id:string}>;
  const index=records.findIndex(x=>x.id===value.id);
  if(index===-1)records.push(value);else records[index]=value;
  const errors=validateCatalog(next);
  if(errors.length)throw new PublishError(422,errors.join('; '));
  return { path, content:JSON.stringify(value,null,2)+'\n', catalog:next, unchanged:!!existing&&stable(existing)===stable(value), message:'Editor: '+(existing?'update ':'add ')+c+'/'+value.id };
}
