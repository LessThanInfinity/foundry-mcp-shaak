/**
 * Foundry side of pull-documents / push-documents: export world Actors and Items as
 * source data, and apply the patch the MCP server computed. Files, diffing and
 * conflict checks all live in the server.
 */
import { folderPath } from './cut-ins.js';

export type SyncKind = 'Actor' | 'Item';

export interface PatchNode {
  update?: Record<string, unknown>;
  create?: Record<string, any[]>;
  delete?: Record<string, string[]>;
  embedded?: Record<string, Array<{ id: string; node: PatchNode }>>;
}

export interface ApplyDocumentInput {
  kind: SyncKind;
  /** Existing document to patch. */
  id?: string;
  patch?: PatchNode;
  /** Full data for a new document. */
  create?: Record<string, any>;
  /** Folder path such as "a/b"; null is the sidebar root, undefined leaves it alone. */
  folder?: string | null;
}

const COLLECTION_KEYS: Record<string, string> = { Item: 'items', ActiveEffect: 'effects' };

function world(kind: SyncKind): any {
  if (kind !== 'Actor' && kind !== 'Item') throw new Error(`Unsupported document kind: ${kind}`);
  return kind === 'Actor' ? (game as any).actors : (game as any).items;
}

export function exportDocuments(input: {
  kind: SyncKind;
  identifiers?: string[];
  folder?: string;
  idsOnly?: boolean;
}) {
  const all: any[] = Array.from(world(input.kind));
  const selected = new Map<string, any>();

  for (const identifier of input.identifiers ?? []) {
    const wanted = identifier.toLowerCase();
    const byId = all.filter(d => d.id === identifier || d.uuid === identifier);
    const matches = byId.length ? byId : all.filter(d => d.name.toLowerCase() === wanted);
    if (matches.length === 0) throw new Error(`${input.kind} not found: ${identifier}`);
    if (matches.length > 1) {
      const ids = matches.map(d => d.id).join(', ');
      throw new Error(`Several ${input.kind}s are named "${identifier}"; use an id: ${ids}`);
    }
    selected.set(matches[0].id, matches[0]);
  }

  if (input.folder) {
    const wanted = input.folder.toLowerCase();
    const inFolder = all.filter(d => {
      const path = (folderPath(d.folder) ?? '').toLowerCase();
      return path === wanted || path.startsWith(`${wanted}/`);
    });
    if (inFolder.length === 0) throw new Error(`No ${input.kind}s in folder: ${input.folder}`);
    for (const d of inFolder) selected.set(d.id, d);
  }

  return {
    worldId: (game as any).world.id as string,
    // Tells copies of one world apart (local test server vs. hosted).
    server: (globalThis as any).location.origin as string,
    documents: Array.from(selected.values()).map(d => ({
      id: d.id as string,
      name: d.name as string,
      folder: folderPath(d.folder),
      ...(input.idsOnly ? {} : { data: d.toObject() }),
    })),
  };
}

async function folderId(kind: SyncKind, path: string | null): Promise<string | null> {
  let parent: any = null;
  for (const name of (path ?? '').split('/').filter(Boolean)) {
    const existing = (game as any).folders.find(
      (f: any) =>
        f.type === kind &&
        f.name.toLowerCase() === name.toLowerCase() &&
        (f.folder?.id ?? null) === (parent?.id ?? null)
    );
    parent =
      existing ?? (await (Folder as any).create({ name, type: kind, folder: parent?.id ?? null }));
  }
  return parent?.id ?? null;
}

/** Replace `{ _compendium: uuid, ...overrides }` entries with the compendium document. */
async function expand(data: any): Promise<any> {
  let result = data;
  if (data?._compendium) {
    const { _compendium, ...overrides } = data;
    const source: any = await (globalThis as any).fromUuid(_compendium);
    if (!source) throw new Error(`Compendium entry not found: ${_compendium}`);
    const base = source.toObject();
    delete base._id;
    delete base.folder;
    base._stats = { ...base._stats, compendiumSource: _compendium };
    result = foundry.utils.mergeObject(base, overrides);
  }
  for (const key of Object.values(COLLECTION_KEYS)) {
    if (Array.isArray(result?.[key])) {
      result = { ...result, [key]: await Promise.all(result[key].map(expand)) };
    }
  }
  return result;
}

async function patchDocument(doc: any, node: PatchNode): Promise<void> {
  if (node.update && Object.keys(node.update).length) await doc.update(node.update);

  for (const [type, ids] of Object.entries(node.delete ?? {})) {
    // A system may already have removed some (PF2e deletes granted items with their parent).
    const present = ids.filter(id => doc[COLLECTION_KEYS[type]].get(id));
    if (present.length) await doc.deleteEmbeddedDocuments(type, present);
  }
  for (const [type, children] of Object.entries(node.embedded ?? {})) {
    for (const child of children) {
      const target = doc[COLLECTION_KEYS[type]].get(child.id);
      if (target) await patchDocument(target, child.node);
    }
  }
  for (const [type, documents] of Object.entries(node.create ?? {})) {
    const expanded = await Promise.all(documents.map(expand));
    await doc.createEmbeddedDocuments(type, expanded, { keepId: true });
  }
}

export async function applyDocument(input: ApplyDocumentInput) {
  const collection = world(input.kind);

  if (input.create) {
    const data = await expand(input.create);
    if (input.folder !== undefined) data.folder = await folderId(input.kind, input.folder);
    const cls: any = input.kind === 'Actor' ? Actor : Item;
    const created = await cls.create(data, { keepId: Boolean(data._id) });
    if (!created) throw new Error(`Foundry did not create ${input.kind} "${data.name}"`);
    return { id: created.id as string };
  }

  const doc = collection.get(input.id);
  if (!doc) throw new Error(`${input.kind} not found: ${input.id}`);
  const node: PatchNode = { ...input.patch };
  if (input.folder !== undefined) {
    node.update = { ...node.update, folder: await folderId(input.kind, input.folder) };
  }
  await patchDocument(doc, node);
  return { id: doc.id as string };
}
