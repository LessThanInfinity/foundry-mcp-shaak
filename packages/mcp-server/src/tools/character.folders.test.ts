import { describe, expect, it, vi } from 'vitest';
import { CharacterTools, folderMatches } from './character.js';

describe('folderMatches', () => {
  it('matches a folder by name, by full path, and its sub-folders', () => {
    expect(folderMatches('Shops/Never Ending Market', 'never ending market')).toBe(true);
    expect(folderMatches('Shops/Never Ending Market', 'Shops/Never Ending Market')).toBe(true);
    expect(folderMatches('Shops/Never Ending Market/Rare', 'Never Ending Market')).toBe(true);
    expect(folderMatches('Shops/Never Ending Market/Rare', 'Shops')).toBe(true);
  });
  it('does not match other folders or unfiled actors', () => {
    expect(folderMatches('Shops', 'Never Ending Market')).toBe(false);
    expect(folderMatches('Never Ending Market 2', 'Never Ending Market')).toBe(false);
    expect(folderMatches(undefined, 'Shops')).toBe(false);
  });
});

function tools(actors: any[]) {
  const logger: any = { info: vi.fn(), debug: vi.fn(), error: vi.fn(), child: () => logger };
  const foundryClient: any = { query: vi.fn().mockResolvedValue(actors) };
  return new CharacterTools({ foundryClient, logger, systemRegistry: {} as any });
}

describe('list-characters folders', () => {
  const actors = [
    { id: 'a', name: 'Anvil', type: 'loot', folder: 'Never Ending Market' },
    { id: 'b', name: 'Forge', type: 'loot', folder: 'Never Ending Market' },
    { id: 'c', name: 'Taka', type: 'character', folder: 'Team' },
    { id: 'd', name: 'Loose', type: 'npc' },
  ];

  it('returns each actor’s folder and a folder summary', async () => {
    const res = await tools(actors).handleListCharacters({});
    expect(res.characters[0]).toMatchObject({ id: 'a', folder: 'Never Ending Market' });
    expect(res.characters[3].folder).toBeUndefined();
    expect(res.folders).toEqual([
      { path: 'Never Ending Market', count: 2 },
      { path: 'Team', count: 1 },
    ]);
  });

  it('filters by folder', async () => {
    const res = await tools(actors).handleListCharacters({ folder: 'never ending market' });
    expect(res.characters.map((c: any) => c.id)).toEqual(['a', 'b']);
    expect(res.filtered).toBe('Filtered by folder: never ending market');
  });

  it('says so when the module is too old to report folders', async () => {
    const old = [{ id: 'a', name: 'Anvil', type: 'loot' }];
    await expect(tools(old).handleListCharacters({ folder: 'x' })).rejects.toThrow(
      /does not report actor folders/
    );
    const res = await tools(old).handleListCharacters({});
    expect(res.folders).toBeUndefined();
  });
});
