import { describe,it,expect } from 'vitest';
import { mkdtempSync, mkdirSync, cpSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GitStore } from '../server/git-store';

describe('isolated Git publishing and SSD synchronization',()=>{
  it('publishes a validated catalog record, synchronizes clean clones, preserves dirty work and rejects stale edits',()=>{
    const dir=mkdtempSync(join(tmpdir(),'nexgen-test-'));
    class FixtureStore extends GitStore {verifyRepo(){/* test-only isolated Git fixture */}}
    try{
      const remote=join(dir,'remote.git'), root=join(dir,'primary'), other=join(dir,'secondary');
      mkdirSync(remote);mkdirSync(root);mkdirSync(other);
      new FixtureStore(remote).git(['init','--bare']);
      const store=new FixtureStore(root);
      store.git(['init','-b','main']);
      store.git(['config','user.name','NexGen QA']);
      store.git(['config','user.email','qa@example.invalid']);
      mkdirSync(join(root,'research-app'));
      cpSync(fileURLToPath(new URL('../data/',import.meta.url)),join(root,'research-app','data'),{recursive:true});
      store.git(['add','.']);store.git(['commit','-m','Fixture']);
      store.git(['remote','add','origin',remote]);store.git(['push','origin','HEAD:refs/heads/main']);
      const snapshot=store.read();
      const base=snapshot.catalog.sources[0];
      const result=store.publish({collection:'sources',baseId:base.id,base,record:{...base,notes:base.notes+' QA revision'}});
      expect(result.status).toBe('published');expect(result.synchronized).toBe(true);
      expect(store.text(['rev-parse','HEAD'])).toBe(result.head);
      expect(store.text(['diff','--name-only',snapshot.head,result.head]).split(/\r?\n/)).toHaveLength(1);
      expect(()=>store.publish({collection:'sources',baseId:base.id,base,record:{...base,notes:'stale edit'}})).toThrow(/changed on GitHub/);
      const secondary=new FixtureStore(other);
      secondary.git(['init','-b','main']);secondary.git(['remote','add','origin',remote]);
      secondary.git(['fetch','origin','main']);secondary.git(['reset','--hard',snapshot.head]);
      expect(secondary.sync().status).toBe('pulled');
      expect(secondary.text(['rev-parse','HEAD'])).toBe(result.head);
      writeFileSync(join(other,'uncommitted.txt'),'preserve');
      expect(()=>secondary.sync()).toThrow(/uncommitted changes/);
      expect(secondary.clean()).toBe(false);
    }finally{rmSync(dir,{recursive:true,force:true});}
  },60000);
});
