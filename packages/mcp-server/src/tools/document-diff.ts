/**
 * Pure helpers for pull-documents / push-documents: normalising exported source data,
 * hashing it, and turning "live vs. local file" into a minimal Foundry patch.
 */
import { createHash } from 'node:crypto';

export type Json = Record<string, any>;

export interface PatchNode {
  update?: Json;
  create?: Record<string, Json[]>;
  delete?: Record<string, string[]>;
  embedded?: Record<string, Array<{ id: string; node: PatchNode }>>;
}

export interface Diff {
  patch: PatchNode | null;
  changes: string[];
}

const EMBEDDED: Array<[key: string, type: string]> = [
  ['items', 'Item'],
  ['effects', 'ActiveEffect'],
];

/** Churns on every save, or belongs to Foundry rather than to the file. */
const IGNORED = ['_stats', 'sort', 'ownership', 'folder'];

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function sortKeys(value: any): any {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map(key => [key, sortKeys(value[key])])
  );
}

const entryKey = (d: Json) => `${d.type ?? ''}\u0000${d.name ?? ''}\u0000${d._id ?? ''}`;

/** Stable, noise-free form of a document, used both on disk and for comparison. */
export function normalize(data: Json): Json {
  const out: Json = { ...data };
  for (const key of IGNORED) delete out[key];
  for (const [key] of EMBEDDED) {
    if (Array.isArray(out[key])) {
      out[key] = out[key]
        .map((child: Json) => normalize(child))
        .sort((a: Json, b: Json) => entryKey(a).localeCompare(entryKey(b)));
    }
  }
  return sortKeys(out);
}

export function hashDocument(data: Json, folder: string | null): string {
  return createHash('sha256')
    .update(JSON.stringify([folder, normalize(data)]))
    .digest('hex')
    .slice(0, 16);
}

const show = (value: unknown) => {
  const text = JSON.stringify(value) ?? 'nothing';
  return text.length > 60 ? `${text.slice(0, 57)}...` : text;
};

function diffFields(live: Json, want: Json, path: string, changes: string[]): Json {
  const update: Json = {};
  for (const key of Object.keys(live)) {
    if (!(key in want)) {
      update[`-=${key}`] = null;
      changes.push(`${path}${key}: removed`);
    }
  }
  for (const [key, value] of Object.entries(want)) {
    const current = live[key];
    if (JSON.stringify(current) === JSON.stringify(value)) continue;
    if (isObject(current) && isObject(value)) {
      const nested = diffFields(current, value, `${path}${key}.`, changes);
      if (Object.keys(nested).length) update[key] = nested;
    } else {
      // Arrays (traits, rule elements) are replaced whole, as Foundry does.
      update[key] = value;
      changes.push(`${path}${key}: ${show(current)} -> ${show(value)}`);
    }
  }
  return update;
}

function diffNode(live: Json, want: Json, path: string, changes: string[]): PatchNode | null {
  const strip = (d: Json) => {
    const rest = { ...d };
    delete rest._id;
    for (const [key] of EMBEDDED) delete rest[key];
    return rest;
  };
  const node: PatchNode = {};
  const update = diffFields(strip(live), strip(want), path, changes);
  if (Object.keys(update).length) node.update = update;

  for (const [key, type] of EMBEDDED) {
    // A file without the key says nothing about that collection, so leave it alone.
    if (!Array.isArray(want[key])) continue;
    const current = new Map<string, Json>((live[key] ?? []).map((d: Json) => [d._id, d]));
    for (const child of want[key] as Json[]) {
      const match = child._id ? current.get(child._id) : undefined;
      const label = `${path}${type} "${child.name ?? match?.name ?? child._compendium}"`;
      if (!match) {
        ((node.create ??= {})[type] ??= []).push(child);
        changes.push(`${label}: added`);
        continue;
      }
      current.delete(child._id);
      if (child.type && match.type && child.type !== match.type) {
        throw new Error(`${label}: type cannot change (${match.type} -> ${child.type})`);
      }
      const nested = diffNode(match, child, `${label} `, changes);
      if (nested) ((node.embedded ??= {})[type] ??= []).push({ id: child._id, node: nested });
    }
    for (const [id, gone] of current) {
      ((node.delete ??= {})[type] ??= []).push(id);
      changes.push(`${path}${type} "${gone.name}": deleted`);
    }
  }
  return Object.keys(node).length ? node : null;
}

export function diffDocuments(live: Json, want: Json): Diff {
  const from = normalize(live);
  const to = normalize(want);
  if (to.type && from.type !== to.type) {
    throw new Error(`Document type cannot change (${from.type} -> ${to.type})`);
  }
  const changes: string[] = [];
  return { patch: diffNode(from, to, '', changes), changes };
}
