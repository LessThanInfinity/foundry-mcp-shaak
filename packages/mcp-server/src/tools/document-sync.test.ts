import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { diffDocuments, hashDocument } from './document-diff.js';
import { DocumentSyncTools, localPath } from './document-sync.js';

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

const goblin = () => ({
  _id: 'actor1',
  name: 'Goblin',
  type: 'npc',
  system: { level: 1, traits: ['goblin'], old: true },
  items: [
    { _id: 'i1', name: 'Dogslicer', type: 'melee', system: { bonus: 7 } },
    { _id: 'i2', name: 'Sneaky', type: 'action', system: {} },
  ],
  effects: [],
  _stats: { modifiedTime: 1 },
});

describe('diffDocuments', () => {
  it('ignores ordering and bookkeeping fields', () => {
    const want = goblin();
    want.items.reverse();
    want._stats.modifiedTime = 99;
    expect(diffDocuments(goblin(), want).changes).toEqual([]);
    expect(hashDocument(want, null)).toBe(hashDocument(goblin(), null));
  });

  it('builds a minimal patch with removals, additions and item edits', () => {
    const want: any = goblin();
    want.system = { level: 2, traits: ['goblin', 'elite'] };
    want.items = [
      { _id: 'i1', name: 'Dogslicer', type: 'melee', system: { bonus: 9 } },
      { name: 'Bow', type: 'melee' },
    ];
    expect(diffDocuments(goblin(), want).patch).toEqual({
      update: { system: { '-=old': null, level: 2, traits: ['goblin', 'elite'] } },
      embedded: { Item: [{ id: 'i1', node: { update: { system: { bonus: 9 } } } }] },
      create: { Item: [{ name: 'Bow', type: 'melee' }] },
      delete: { Item: ['i2'] },
    });
  });

  it('leaves a collection alone when the file omits it', () => {
    const want: any = goblin();
    delete want.items;
    expect(diffDocuments(goblin(), want).patch).toBeNull();
  });

  it('refuses a type change', () => {
    expect(() => diffDocuments(goblin(), { ...goblin(), type: 'character' })).toThrow(/type/);
  });
});

describe('localPath', () => {
  it('converts WSL paths for a Windows server', () => {
    expect(localPath('/mnt/c/Users/me/vault', 'win32')).toBe('C:\\Users\\me\\vault');
  });
});

describe('DocumentSyncTools', () => {
  let dir: string;
  let actors: Map<string, any>;
  let applied: any[];
  let tools: DocumentSyncTools;
  let server: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'sync-'));
    actors = new Map([['actor1', goblin()]]);
    applied = [];
    server = 'https://hosted';
    const foundryClient = {
      query: async (method: string, data: any) => {
        if (method.endsWith('applyDocument')) {
          applied.push(data);
          if (data.create) {
            actors.set('new1', { ...clone(data.create), _id: 'new1' });
            return { id: 'new1' };
          }
          Object.assign(actors.get(data.id).system, data.patch.update.system);
          return { id: data.id };
        }
        const ids: string[] = data.identifiers ?? [];
        const missing = ids.find(id => !actors.has(id));
        if (missing) throw new Error(`Actor not found: ${missing}`);
        return {
          worldId: 'world',
          server,
          documents: ids.map(id => ({
            id,
            name: actors.get(id).name,
            folder: null,
            ...(data.idsOnly ? {} : { data: clone(actors.get(id)) }),
          })),
        };
      },
    };
    const logger: any = { child: () => logger, warn: () => {} };
    tools = new DocumentSyncTools({ foundryClient: foundryClient as any, logger });
  });

  afterEach(() => rm(dir, { recursive: true, force: true }));

  const pull = (extra = {}) =>
    tools.handlePullDocuments({ directory: dir, identifiers: ['actor1'], ...extra });
  const push = (extra = {}) => tools.handlePushDocuments({ paths: [dir], ...extra });
  const file = () => path.join(dir, 'actors', 'goblin.actor1.json');
  const edit = async (change: (content: any) => void) => {
    const content = JSON.parse(await readFile(file(), 'utf8'));
    change(content);
    await writeFile(file(), JSON.stringify(content));
  };

  it('pulls, dry-runs, pushes, then reports unchanged', async () => {
    await pull();
    await edit(c => (c.document.system.level = 3));

    const dry = await push({ dryRun: true });
    expect(dry.results[0]).toMatchObject({ status: 'would-update' });
    expect(applied).toHaveLength(0);

    expect((await push()).results[0]).toMatchObject({ status: 'updated' });
    expect(await push()).toMatchObject({ unchanged: 1, results: [] });
  });

  it('refuses to overwrite a change made in Foundry unless forced', async () => {
    await pull();
    await edit(c => (c.document.system.level = 3));
    actors.get('actor1').system.hp = 4;

    expect((await push()).results[0]).toMatchObject({ status: 'conflict' });
    expect(applied).toHaveLength(0);
    await push({ force: true });
    expect(applied).toHaveLength(1);
  });

  it('keeps unpushed local edits on pull', async () => {
    await pull();
    await edit(c => (c.document.system.level = 3));
    expect(await pull()).toMatchObject({ pulled: 0 });
    expect(await pull({ overwrite: true })).toMatchObject({ pulled: 1 });
  });

  it('promotes a file tested on a local copy to the hosted game', async () => {
    const hosted = actors;
    const local = new Map([['actor1', goblin()]]);
    const use = (name: 'hosted' | 'local') => {
      server = `https://${name}`;
      actors = name === 'local' ? local : hosted;
    };
    await pull();
    await edit(c => (c.document.system.level = 3));

    use('local');
    expect((await push({ force: true })).results[0]).toMatchObject({ status: 'updated' });

    use('hosted');
    expect(await push()).toMatchObject({
      server: 'https://hosted',
      results: [{ status: 'updated' }],
    });
    expect(hosted.get('actor1')!.system.level).toBe(3);
  });

  it('accepts an identical copy without force, then pushes edits to it', async () => {
    await pull();
    server = 'https://local';
    expect(await push()).toMatchObject({ unchanged: 1 });
    await edit(c => (c.document.system.level = 3));
    expect((await push()).results[0]).toMatchObject({ status: 'updated' });
  });

  it('does not pull the hosted version over edits only pushed locally', async () => {
    await pull();
    await edit(c => (c.document.system.level = 3));
    const hosted = actors;
    server = 'https://local';
    actors = new Map([['actor1', goblin()]]);
    await push({ force: true });
    server = 'https://hosted';
    actors = hosted;
    expect(await pull()).toMatchObject({ pulled: 0 });
  });

  it('reports edits Foundry did not accept and keeps the file', async () => {
    await pull();
    await edit(c => (c.document.name = 'Boss'));
    await edit(c => (c.document.system.level = 3));
    expect((await push()).results[0]).toMatchObject({ status: 'partial' });
    expect(await readFile(file(), 'utf8')).toContain('Boss');
  });

  it('creates a hand-written document and writes the id back', async () => {
    const source = path.join(dir, 'new.json');
    await writeFile(
      source,
      JSON.stringify({ foundry: { kind: 'Actor' }, document: { name: 'Ogre', type: 'npc' } })
    );
    expect((await push()).results[0]).toMatchObject({ status: 'created', id: 'new1' });
    expect(JSON.parse(await readFile(source, 'utf8')).document._id).toBe('new1');
    expect(await readdir(dir)).toEqual(['new.json']);
  });
});
