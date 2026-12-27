/**
 * pull-documents / push-documents: keep world Actors and Items as JSON files (in git)
 * and publish edits back to the live world.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { FoundryClient } from '../foundry-client.js';
import { Logger } from '../logger.js';
import { diffDocuments, hashDocument, Json, normalize } from './document-diff.js';

export interface DocumentSyncToolsOptions {
  foundryClient: FoundryClient;
  logger: Logger;
}

type Kind = 'Actor' | 'Item';

interface SyncFile {
  foundry: {
    kind: Kind;
    worldId?: string;
    folder?: string | null;
    /** Last synced state per Foundry server, so local and hosted copies stay separate. */
    synced?: Record<string, string>;
  };
  document: Json;
}

interface Live {
  worldId: string;
  server: string;
  documents: Array<{ id: string; name: string; folder: string | null; data: Json }>;
}

const QUERY_TIMEOUT_MS = 90000;

const pullSchema = z
  .object({
    directory: z.string().min(1),
    kind: z.enum(['Actor', 'Item']).default('Actor'),
    identifiers: z.array(z.string().min(1)).optional(),
    folder: z.string().min(1).optional(),
    overwrite: z.boolean().default(false),
  })
  .strict();

const pushSchema = z
  .object({
    paths: z.array(z.string().min(1)).min(1),
    dryRun: z.boolean().default(false),
    force: z.boolean().default(false),
  })
  .strict();

/** The server usually runs on Windows while the caller may hand it a WSL path. */
export function localPath(input: string, platform: string = process.platform): string {
  const wsl = /^\/mnt\/([a-z])(\/.*)?$/.exec(input);
  if (platform === 'win32' && wsl) {
    return `${wsl[1].toUpperCase()}:${(wsl[2] ?? '/').replace(/\//g, '\\')}`;
  }
  if (!path.isAbsolute(input)) throw new Error(`Path must be absolute: ${input}`);
  return input;
}

async function jsonFiles(target: string): Promise<string[]> {
  let stat;
  try {
    stat = await fs.stat(target);
  } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return [];
    throw error;
  }
  if (!stat.isDirectory()) return [target];
  const found: string[] = [];
  for (const entry of await fs.readdir(target, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const child = path.join(target, entry.name);
    if (entry.isDirectory()) found.push(...(await jsonFiles(child)));
    else if (entry.name.endsWith('.json')) found.push(child);
  }
  return found.sort();
}

/** Returns null for JSON that is not one of ours. */
async function readSyncFile(file: string): Promise<SyncFile | null> {
  const parsed = JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
  const kind = parsed?.foundry?.kind;
  return (kind === 'Actor' || kind === 'Item') && parsed.document ? parsed : null;
}

function saveSyncFile(file: string, content: SyncFile): Promise<void> {
  return fs.writeFile(file, `${JSON.stringify(content, null, 2)}\n`, 'utf8');
}

/** Write the live document to disk, keeping what is known about other servers. */
async function writeSyncFile(
  file: string,
  kind: Kind,
  { worldId, server, documents }: Live,
  synced: Record<string, string> = {}
): Promise<void> {
  const live = documents[0]!;
  await fs.mkdir(path.dirname(file), { recursive: true });
  await saveSyncFile(file, {
    foundry: {
      kind,
      worldId,
      folder: live.folder,
      synced: { ...synced, [server]: hashDocument(live.data, live.folder) },
    },
    document: normalize(live.data),
  });
}

const fileName = (name: string, id: string) =>
  `${
    name
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'unnamed'
  }.${id}.json`;

export class DocumentSyncTools {
  private foundryClient: FoundryClient;
  private logger: Logger;

  constructor({ foundryClient, logger }: DocumentSyncToolsOptions) {
    this.foundryClient = foundryClient;
    this.logger = logger.child({ component: 'DocumentSyncTools' });
  }

  getToolDefinitions() {
    return [
      {
        name: 'pull-documents',
        description:
          'Save world Actors (NPCs, PCs, loot, hazards...) or world Items to local JSON files, ' +
          'one per document, including embedded items and effects. Use git to track them and ' +
          'push-documents to publish edits. Give "identifiers" (ids or exact names) and/or ' +
          '"folder". A file already under "directory" for the same document is updated in ' +
          'place. Files with unpushed local edits are skipped unless "overwrite" is true.',
        inputSchema: {
          type: 'object',
          properties: {
            directory: { type: 'string', description: 'Absolute directory for the files.' },
            kind: { type: 'string', enum: ['Actor', 'Item'], description: 'Default Actor.' },
            identifiers: { type: 'array', items: { type: 'string' } },
            folder: { type: 'string', description: 'Sidebar folder path, e.g. "a/b".' },
            overwrite: { type: 'boolean' },
          },
          required: ['directory'],
        },
      },
      {
        name: 'push-documents',
        description:
          'Publish local JSON files (from pull-documents, or hand-written) to the world. Always ' +
          'run with "dryRun": true first and show the changes. Only changed fields are sent. ' +
          'Embedded items and effects are matched by _id: ones without a match are added, ones ' +
          'missing from the file are DELETED. Documents themselves are never deleted. A ' +
          'document that changed in Foundry since its last sync is refused unless "force" is ' +
          'true. Sync state is kept per server, so one file can go to a local test copy and ' +
          'then the hosted game; the response names the server. Pull from the hosted game ' +
          'first so it has a baseline.\n' +
          'New document: {"foundry":{"kind":"Actor","folder":"a/b"},"document":{"name":..,' +
          '"type":"npc","system":{..},"items":[..]}} without _id. An entry such as ' +
          '{"_compendium":"Compendium.pf2e.equipment-srd.Item.<id>","system":{..}} copies that ' +
          'compendium entry and applies the other keys over it. After a push the file is ' +
          'rewritten from Foundry, with ids filled in. GM-only, needs Allow Write Operations.',
        inputSchema: {
          type: 'object',
          properties: {
            paths: {
              type: 'array',
              items: { type: 'string' },
              description: 'Absolute paths of files or directories.',
            },
            dryRun: { type: 'boolean', description: 'Report changes without writing.' },
            force: {
              type: 'boolean',
              description: 'Overwrite changes made in Foundry, or push to a different world.',
            },
          },
          required: ['paths'],
        },
      },
    ];
  }

  private async query(method: string, data: unknown): Promise<any> {
    const result: any = await this.foundryClient.query(
      `foundry-mcp-bridge.${method}`,
      data,
      QUERY_TIMEOUT_MS
    );
    if (result?.success === false) throw new Error(result.error ?? `${method} failed`);
    return result;
  }

  private async exportDocuments(data: {
    kind: Kind;
    identifiers?: string[];
    folder?: string;
    idsOnly?: boolean;
  }): Promise<Live> {
    const live: Live = await this.query('exportDocuments', data);
    if (!live.server) throw new Error('Update the Foundry MCP Bridge module on this server');
    return live;
  }

  async handlePullDocuments(args: unknown) {
    const { directory, kind, identifiers, folder, overwrite } = pullSchema.parse(args);
    if (!identifiers?.length && !folder) throw new Error('Give "identifiers" or "folder"');
    const root = localPath(directory);

    const existing = new Map<string, { file: string; content: SyncFile }>();
    for (const file of await jsonFiles(root)) {
      const content = await readSyncFile(file).catch(() => null);
      if (content?.foundry.kind === kind && content.document._id) {
        existing.set(content.document._id, { file, content });
      }
    }

    const list = await this.exportDocuments({
      kind,
      ...(identifiers ? { identifiers } : {}),
      ...(folder ? { folder } : {}),
      idsOnly: true,
    });

    const written: string[] = [];
    const skipped: string[] = [];
    // One document per query keeps large pulls inside the message and time limits.
    for (const { id, name } of list.documents) {
      const local = existing.get(id);
      const live = await this.exportDocuments({ kind, identifiers: [id] });
      const current = live.documents[0]!;
      if (local && !overwrite) {
        const { synced, folder: localFolder = null } = local.content.foundry;
        const localHash = hashDocument(local.content.document, localFolder);
        if (
          localHash !== synced?.[live.server] &&
          localHash !== hashDocument(current.data, current.folder)
        ) {
          skipped.push(`${local.file}: has edits that are not on ${live.server}`);
          continue;
        }
      }
      const file = local?.file ?? path.join(root, `${kind.toLowerCase()}s`, fileName(name, id));
      await writeSyncFile(file, kind, live, local?.content.foundry.synced);
      written.push(file);
    }
    return { server: list.server, pulled: written.length, files: written, skipped };
  }

  async handlePushDocuments(args: unknown) {
    const { paths, dryRun, force } = pushSchema.parse(args);
    const files: string[] = [];
    for (const input of paths) {
      const found = await jsonFiles(localPath(input));
      if (!found.length) throw new Error(`No JSON files at ${input}`);
      files.push(...found);
    }

    const results: Json[] = [];
    for (const file of new Set(files)) {
      try {
        const content = await readSyncFile(file);
        if (!content) continue;
        results.push({ file, ...(await this.pushOne(file, content, dryRun, force)) });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn('Push failed', { file, error: message });
        results.push({ file, status: 'error', error: message });
      }
    }
    // Unchanged files are only counted, so pushing a whole directory stays readable.
    const unchanged = results.filter(r => r.status === 'unchanged').length;
    const { server } = await this.exportDocuments({ kind: 'Actor' });
    return { server, dryRun, unchanged, results: results.filter(r => r.status !== 'unchanged') };
  }

  private async pushOne(
    file: string,
    { foundry, document }: SyncFile,
    dryRun: boolean,
    force: boolean
  ): Promise<Json> {
    const { kind, synced } = foundry;
    const id: string | undefined = document._id;
    const found = await this.exportDocuments({ kind });
    const { server } = found;
    const baseHash = synced?.[server];
    if (foundry.worldId && foundry.worldId !== found.worldId && !force) {
      return {
        status: 'conflict',
        reason: `File is from world "${foundry.worldId}", connected to "${found.worldId}"`,
      };
    }

    let live: Live['documents'][number] | undefined;
    if (id) {
      try {
        live = (await this.exportDocuments({ kind, identifiers: [id] })).documents[0];
      } catch (error) {
        if (!(error instanceof Error && error.message.includes('not found'))) throw error;
      }
    }

    if (!live) {
      if (baseHash && !force) {
        return { status: 'conflict', reason: `Deleted on ${server} since the last sync` };
      }
      if (!document._compendium && !(document.name && document.type)) {
        throw new Error('New documents need name and type, or _compendium');
      }
      if (dryRun) return { status: 'would-create', name: document.name };
      const { id: newId } = await this.query('applyDocument', {
        kind,
        create: document,
        ...(foundry.folder !== undefined ? { folder: foundry.folder } : {}),
      });
      await this.refresh(file, kind, newId, synced);
      return { status: 'created', name: document.name, id: newId };
    }

    const wantFolder = foundry.folder === undefined ? live.folder : foundry.folder;
    const liveHash = hashDocument(live.data, live.folder);
    // Already identical (e.g. a fresh copy of the world): just remember that.
    const matches = async (): Promise<Json> => {
      if (!dryRun && baseHash !== liveHash) {
        await saveSyncFile(file, {
          foundry: { ...foundry, synced: { ...synced, [server]: liveHash } },
          document,
        });
      }
      return { status: 'unchanged' };
    };
    if (hashDocument(document, wantFolder) === liveHash) return matches();
    if (!force && hashDocument(document, wantFolder) === baseHash) {
      return { status: 'unchanged' };
    }
    const { patch, changes } = diffDocuments(live.data, document);
    const moved = wantFolder !== live.folder;
    if (moved) changes.push(`folder: ${live.folder ?? '(root)'} -> ${wantFolder ?? '(root)'}`);
    if (!changes.length) return matches();

    const name = document.name ?? live.name;
    if (liveHash !== baseHash && !force) {
      return {
        status: 'conflict',
        name,
        reason:
          (baseHash
            ? `Changed on ${server} since the last sync.`
            : `Never synced with ${server}, and it differs from the file.`) +
          ' Check "wouldChange", then push with "force" to make it match the file, or pull ' +
          'with "overwrite" and re-apply your edits from git.',
        wouldChange: changes,
      };
    }
    if (dryRun) return { status: 'would-update', name, changes };

    await this.query('applyDocument', {
      kind,
      id,
      ...(patch ? { patch } : {}),
      ...(moved ? { folder: wantFolder } : {}),
    });

    const after = (await this.exportDocuments({ kind, identifiers: [id!] })).documents[0];
    // Added entries have no stable id in the file, so only check the rest.
    const expected = { ...document };
    const actual = { ...after.data };
    for (const key of ['items', 'effects']) {
      if (!Array.isArray(expected[key])) continue;
      const ids = new Set(expected[key].map((d: Json) => d._id).filter(Boolean));
      const liveIds = new Set((live.data[key] ?? []).map((d: Json) => d._id));
      expected[key] = expected[key].filter((d: Json) => liveIds.has(d._id));
      actual[key] = (actual[key] ?? []).filter((d: Json) => ids.has(d._id) && liveIds.has(d._id));
    }
    const notApplied = diffDocuments(actual, expected).changes;

    if (notApplied.length) {
      // Keep the file's edits, but rebase it so a corrected retry is not a conflict.
      const rebased = { ...synced, [server]: hashDocument(after.data, after.folder) };
      await saveSyncFile(file, { foundry: { ...foundry, synced: rebased }, document });
      return { status: 'partial', name, changes, notApplied };
    }
    await writeSyncFile(file, kind, { ...found, documents: [after] }, synced);
    return { status: 'updated', name, changes };
  }

  private async refresh(
    file: string,
    kind: Kind,
    id: string,
    synced?: Record<string, string>
  ): Promise<void> {
    const live = await this.exportDocuments({ kind, identifiers: [id] });
    await writeSyncFile(file, kind, live, synced);
  }
}
