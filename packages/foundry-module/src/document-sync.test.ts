import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyDocument, exportDocuments } from './document-sync.js';

afterEach(() => vi.unstubAllGlobals());

describe('applyDocument', () => {
  it('updates, deletes, patches and creates embedded documents', async () => {
    const item: any = { id: 'i1', update: vi.fn() };
    const items = new Map([
      ['i1', item],
      ['i2', { id: 'i2' }],
    ]);
    const actor: any = {
      id: 'a1',
      items,
      update: vi.fn(),
      deleteEmbeddedDocuments: vi.fn(),
      createEmbeddedDocuments: vi.fn(),
    };
    vi.stubGlobal('game', { actors: new Map([['a1', actor]]) });
    vi.stubGlobal('foundry', { utils: { mergeObject: (a: any, b: any) => ({ ...a, ...b }) } });
    vi.stubGlobal('fromUuid', async () => ({
      toObject: () => ({ _id: 'x', name: 'Longsword', type: 'weapon' }),
    }));

    await applyDocument({
      kind: 'Actor',
      id: 'a1',
      patch: {
        update: { name: 'New' },
        delete: { Item: ['i2', 'gone'] },
        embedded: { Item: [{ id: 'i1', node: { update: { 'system.x': 1 } } }] },
        create: { Item: [{ _compendium: 'Compendium.a.b.Item.c', name: 'Fine Sword' }] },
      },
    });

    expect(actor.update).toHaveBeenCalledWith({ name: 'New' });
    expect(actor.deleteEmbeddedDocuments).toHaveBeenCalledWith('Item', ['i2']);
    expect(item.update).toHaveBeenCalledWith({ 'system.x': 1 });
    const [, created] = actor.createEmbeddedDocuments.mock.calls[0];
    expect(created[0]).toMatchObject({ name: 'Fine Sword', type: 'weapon' });
    expect(created[0]._id).toBeUndefined();
  });
});

describe('exportDocuments', () => {
  it('reports which server the documents came from', () => {
    vi.stubGlobal('game', { actors: new Map(), world: { id: 'w' } });
    vi.stubGlobal('location', { origin: 'http://localhost:30000' });
    expect(exportDocuments({ kind: 'Actor' }).server).toBe('http://localhost:30000');
  });
});
