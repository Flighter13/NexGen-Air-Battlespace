import {describe,it,expect} from 'vitest';import{catalog}from '../src/data/catalog';import{validateRecord}from '../editor/validation';
describe('local authoring validation',()=>{
 it('accepts an existing source record',()=>{expect(validateRecord('sources',catalog.sources[0]).ok).toBe(true)});
 it('rejects a missing source citation',()=>{const record=structuredClone(catalog.entities[0]);record.claims[0].citations=[{sourceId:'no-such-source',locator:'none'}];const result=validateRecord('entities',record);expect(result.ok).toBe(false);expect(result.errors.join(' ')).toContain('missing sources')});
 it('rejects invalid structured records',()=>{expect(validateRecord('entities',{id:'incomplete'}).ok).toBe(false)});
});
describe('authoring identifiers and December research',()=>{
 it('rejects unsafe identifiers',()=>{const source={...catalog.sources[0],id:'../escape'};expect(validateRecord('sources',source,'').ok).toBe(false)});
 it('blocks accidental overwrite of a published ID during new-record creation',()=>{expect(validateRecord('sources',catalog.sources[0],'').ok).toBe(false)});
 it('blocks changing the identity of a published record',()=>{expect(validateRecord('sources',{...catalog.sources[0],id:'new-id'},catalog.sources[0].id).ok).toBe(false)});
 it('accepts a new source with a unique ID',()=>{expect(validateRecord('sources',{...catalog.sources[0],id:'new-source-test'},'').ok).toBe(true)});
 it('recognizes the December additions as sourced library profiles',()=>{for(const id of ['gripen-cd','mq25a','mq9b','xbat','eurofighter']){const record=catalog.entities.find(e=>e.id===id);expect(record).toBeDefined();expect(record!.claims.every(c=>c.citations.length>0)).toBe(true);expect(validateRecord('entities',record).ok).toBe(true)}});
});