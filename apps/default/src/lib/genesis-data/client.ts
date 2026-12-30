/**
 * Local Genesis Data SDK.
 *
 * Persistent "Tri-Key" data engine for standalone (offline) use:
 * - IndexedDB primary store (`genesis:idb:<spaceId>`)
 * - synchronous in-memory cache
 * - localStorage fallback (`genesis:local:db:<spaceId>`), only while the
 *   serialized payload stays under 4 MB
 * - first-run hydration from `src/data/seed.json`
 *
 * Every row keeps each field under three keys: the stable field id
 * (`@jstat`), its attribute path (`/attributes/@jstat`) and its display name
 * (`Status`). Reads fall back across all three via `getFieldValue`.
 */
import seedJson from '@/data/seed.json';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/** A serialized project row, flat across the whole project. */
export interface GenesisNode {
  id: string;
  fieldValues: Record<string, string>;
  parentId: string | null;
}

/** Fields for a new row. Keys may be display names, field ids or paths. */
export type NewNodeFields = Record<string, string> & { parentId?: string };

export interface ClientOptions {
  /** Accepted for SDK compatibility; local reads are effectively instant. */
  timeoutMs?: number;
  /** Caller abort signal (e.g. component unmount). */
  signal?: AbortSignal;
  /** Ignored locally - there is no network to retry. */
  retries?: number;
}

export interface DataMutationEvent {
  type: 'created' | 'updated' | 'deleted' | 'imported' | 'reset';
  projectId: string;
  nodeId?: string;
  fields?: Record<string, string>;
}

export interface StorageStats {
  spaceId: string;
  storageMode: 'indexeddb' | 'localstorage' | 'memory';
  projects: number;
  rows: number;
  serializedBytes: number;
  localStorageMirrored: boolean;
}

// ---------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------

interface SeedFieldSchema {
  type: string;
  displayName?: string;
  title?: string;
  options?: Record<string, { id: string; name: string; color?: string }>;
}

interface SeedRow {
  id: string;
  parentId: null;
  content: string;
  fieldValues: Record<string, string>;
}

interface SeedBundle {
  spaceId: string;
  generatedAt: string;
  schemas: Record<string, Record<string, SeedFieldSchema>>;
  projects: Record<string, SeedRow[]>;
}

const SEED = seedJson as unknown as SeedBundle;
if (SEED == null || typeof SEED !== 'object' || SEED.projects == null) {
  throw new Error('src/data/seed.json is missing or malformed. Run `npm run seed`.');
}

const SPACE_ID = typeof SEED.spaceId === 'string' && SEED.spaceId !== '' ? SEED.spaceId : 'local-workspace';
const SCHEMAS: Record<string, Record<string, SeedFieldSchema>> = SEED.schemas ?? {};
const SEED_PROJECTS: Record<string, SeedRow[]> = SEED.projects ?? {};

// ---------------------------------------------------------------------------
// Storage constants
// ---------------------------------------------------------------------------

const IDB_NAME = `genesis:idb:${SPACE_ID}`;
const IDB_STORE = 'workspace';
const IDB_KEY = 'db';
const LS_KEY = `genesis:local:db:${SPACE_ID}`;
const MAX_LOCAL_STORAGE_BYTES = 4_000_000;
const DB_VERSION = 1;

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

interface LocalDatabase {
  spaceId: string;
  version: number;
  seedGeneratedAt: string;
  updatedAt: string;
  projects: Record<string, GenesisNode[]>;
}

// ---------------------------------------------------------------------------
// Module state
// ---------------------------------------------------------------------------

let cache: LocalDatabase | null = null;
let hydration: Promise<void> | null = null;
let storageMode: StorageStats['storageMode'] = 'memory';
let localStorageMirrored = false;
let localStorageDisabled = false;

type MutationListener = (event: DataMutationEvent) => void;
const mutationListeners = new Set<MutationListener>();

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

function logRuntime(message: string, detail?: unknown): void {
  // eslint-disable-next-line no-console
  console.log(`[RUNTIME:DATA] ${message}`, detail ?? '');
}

function warnRuntime(message: string, detail?: unknown): void {
  // eslint-disable-next-line no-console
  console.warn(`[RUNTIME:DATA] ${message}`, detail ?? '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

function byteLength(value: string): number {
  try {
    return new TextEncoder().encode(value).length;
  } catch {
    return value.length * 2;
  }
}

function newId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // fall through
  }
  return `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function cloneNode(node: GenesisNode): GenesisNode {
  return { id: node.id, parentId: node.parentId, fieldValues: { ...node.fieldValues } };
}

function ensureString(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (obj.optionId != null) return String(obj.optionId);
    if (obj.dateTime != null) return String(obj.dateTime);
    if (obj.value != null) return ensureString(obj.value);
    try {
      return JSON.stringify(obj);
    } catch {
      return '';
    }
  }
  return String(value);
}

function assertSafeKey(key: string): void {
  if (DANGEROUS_KEYS.has(key)) {
    throw new Error(`Rejected unsafe field key "${key}" (prototype pollution guard).`);
  }
}

function assertProjectId(projectId: string): void {
  if (typeof projectId !== 'string' || projectId.trim() === '') {
    throw new Error('Project ID cannot be empty');
  }
}

/** Validates an untrusted object tree before it can enter the local database. */
function assertSafeObject(value: unknown, depth = 0): void {
  if (depth > 12) throw new Error('Imported data is nested too deeply.');
  if (Array.isArray(value)) {
    for (const item of value) assertSafeObject(item, depth + 1);
    return;
  }
  if (!isRecord(value)) return;
  for (const key of Object.keys(value)) {
    assertSafeKey(key);
    assertSafeObject(value[key], depth + 1);
  }
}

// ---------------------------------------------------------------------------
// Database shape
// ---------------------------------------------------------------------------

function seedDatabase(): LocalDatabase {
  const projects: Record<string, GenesisNode[]> = {};
  for (const [projectId, rows] of Object.entries(SEED_PROJECTS)) {
    projects[projectId] = rows.map((row) => ({
      id: row.id,
      parentId: null,
      fieldValues: { ...row.fieldValues },
    }));
  }
  return {
    spaceId: SPACE_ID,
    version: DB_VERSION,
    seedGeneratedAt: SEED.generatedAt ?? '',
    updatedAt: new Date().toISOString(),
    projects,
  };
}

function isValidDatabase(value: unknown): value is LocalDatabase {
  if (!isRecord(value)) return false;
  if (value.spaceId !== SPACE_ID) return false;
  if (!isRecord(value.projects)) return false;
  for (const rows of Object.values(value.projects)) {
    if (!Array.isArray(rows)) return false;
    for (const row of rows) {
      if (!isRecord(row) || typeof row.id !== 'string' || !isRecord(row.fieldValues)) return false;
    }
  }
  return true;
}

function normalizeDatabase(value: LocalDatabase): LocalDatabase {
  const projects: Record<string, GenesisNode[]> = {};
  for (const [projectId, rows] of Object.entries(value.projects)) {
    if (DANGEROUS_KEYS.has(projectId)) continue;
    projects[projectId] = rows
      .filter((row) => !DANGEROUS_KEYS.has(row.id))
      .map((row) => {
        const fieldValues: Record<string, string> = {};
        for (const [key, raw] of Object.entries(row.fieldValues)) {
          if (DANGEROUS_KEYS.has(key)) continue;
          fieldValues[key] = ensureString(raw);
        }
        return {
          id: row.id,
          parentId: typeof row.parentId === 'string' ? row.parentId : null,
          fieldValues,
        };
      });
  }
  return {
    spaceId: SPACE_ID,
    version: DB_VERSION,
    seedGeneratedAt: typeof value.seedGeneratedAt === 'string' ? value.seedGeneratedAt : '',
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : new Date().toISOString(),
    projects,
  };
}

// ---------------------------------------------------------------------------
// IndexedDB
// ---------------------------------------------------------------------------

function idbAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB != null;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
    request.onblocked = () => reject(new Error('IndexedDB open blocked'));
  });
}

async function idbRead(): Promise<unknown> {
  if (!idbAvailable()) return null;
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const request = tx.objectStore(IDB_STORE).get(IDB_KEY);
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB read failed'));
    });
  } finally {
    db.close();
  }
}

async function idbWrite(value: LocalDatabase): Promise<boolean> {
  if (!idbAvailable()) return false;
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write aborted'));
    });
    return true;
  } finally {
    db.close();
  }
}

// ---------------------------------------------------------------------------
// localStorage fallback
// ---------------------------------------------------------------------------

function localStorageAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage != null;
  } catch {
    return false;
  }
}

function localStorageRead(): unknown {
  if (!localStorageAvailable()) return null;
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    return raw == null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

function localStorageWrite(value: LocalDatabase): void {
  if (!localStorageAvailable() || localStorageDisabled) {
    localStorageMirrored = false;
    if (storageMode === 'localstorage') storageMode = 'memory';
    return;
  }
  const serialized = JSON.stringify(value);
  if (byteLength(serialized) > MAX_LOCAL_STORAGE_BYTES) {
    localStorageMirrored = false;
    if (storageMode === 'localstorage') storageMode = 'memory';
    warnRuntime('Payload exceeds 4 MB - IndexedDB only', { bytes: byteLength(serialized) });
    return;
  }
  try {
    window.localStorage.setItem(LS_KEY, serialized);
    localStorageMirrored = true;
  } catch (err) {
    localStorageMirrored = false;
    localStorageDisabled = true;
    if (storageMode === 'localstorage') storageMode = 'memory';
    const name = err instanceof Error ? err.name : '';
    if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') {
      warnRuntime('localStorage quota exceeded - staying on IndexedDB', { bytes: byteLength(serialized) });
    } else {
      warnRuntime('localStorage write failed - staying on IndexedDB', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Hydration & persistence
// ---------------------------------------------------------------------------

async function hydrate(): Promise<void> {
  if (cache != null) return;
  let loaded: LocalDatabase | null = null;

  try {
    const fromIdb = await idbRead();
    if (isValidDatabase(fromIdb)) {
      loaded = normalizeDatabase(fromIdb);
      storageMode = 'indexeddb';
    }
  } catch (err) {
    warnRuntime('IndexedDB read failed', { error: err instanceof Error ? err.message : String(err) });
  }

  if (loaded == null) {
    const fromLs = localStorageRead();
    if (isValidDatabase(fromLs)) {
      loaded = normalizeDatabase(fromLs);
      storageMode = 'localstorage';
    }
  }

  if (loaded == null) {
    loaded = seedDatabase();
    storageMode = idbAvailable() ? 'indexeddb' : localStorageAvailable() ? 'localstorage' : 'memory';
    logRuntime('First run - hydrated from src/data/seed.json', {
      projects: Object.keys(loaded.projects).length,
      storage: storageMode,
    });
  }

  cache = loaded;
  await persist();
}

function ensureHydrated(): Promise<void> {
  if (cache != null) return Promise.resolve();
  if (hydration == null) {
    hydration = hydrate().catch((err) => {
      hydration = null;
      throw err;
    });
  }
  return hydration;
}

async function persist(): Promise<void> {
  if (cache == null) return;
  cache.updatedAt = new Date().toISOString();
  try {
    const wrote = await idbWrite(cache);
    if (wrote) storageMode = 'indexeddb';
  } catch (err) {
    warnRuntime('IndexedDB write failed', { error: err instanceof Error ? err.message : String(err) });
  }
  localStorageWrite(cache);
}

/** Eager hydration helper for app bootstrap. */
export async function initializeGenesisData(): Promise<void> {
  await ensureHydrated();
}

// ---------------------------------------------------------------------------
// Field mirroring (Tri-Key)
// ---------------------------------------------------------------------------

const fieldIndexCache = new Map<string, Map<string, string>>();

/**
 * displayName -> winning fieldId for a project.
 *
 * A collision winner is the field whose attribute path and display-name key
 * carry the same value in the stored rows (the seeder already applied the
 * lower-rank rule); otherwise the first schema field wins.
 */
function fieldIndex(projectId: string): Map<string, string> {
  const cached = fieldIndexCache.get(projectId);
  if (cached != null) return cached;

  const schema = SCHEMAS[projectId] ?? {};
  const rows = cache?.projects[projectId] ?? [];
  const index = new Map<string, string>();
  const byName = new Map<string, string[]>();

  for (const fieldId of Object.keys(schema)) {
    const name = schema[fieldId].displayName ?? schema[fieldId].title;
    if (name == null || name === '') continue;
    const list = byName.get(name) ?? [];
    list.push(fieldId);
    byName.set(name, list);
  }

  for (const [name, fieldIds] of byName) {
    const winner =
      fieldIds.find((fieldId) =>
        rows.some(
          (row) =>
            row.fieldValues[name] != null &&
            row.fieldValues[name] === row.fieldValues[`/attributes/${fieldId}`],
        ),
      ) ?? fieldIds[0];
    index.set(name, winner);
  }

  fieldIndexCache.set(projectId, index);
  return index;
}

function resolveFieldId(
  projectId: string,
  key: string,
): { fieldId: string; schema?: SeedFieldSchema } | null {
  const schema = SCHEMAS[projectId] ?? {};
  const index = fieldIndex(projectId);

  if (key.startsWith('/attributes/')) {
    const fieldId = key.slice('/attributes/'.length);
    return fieldId in schema ? { fieldId, schema: schema[fieldId] } : { fieldId };
  }
  if (key.startsWith('@') && key in schema) {
    return { fieldId: key, schema: schema[key] };
  }
  const byName = index.get(key);
  if (byName != null) return { fieldId: byName, schema: schema[byName] };
  if (key.startsWith('@')) return { fieldId: key };
  return null;
}

/** Expands one incoming field into id, path and (unique) display-name keys. */
function mirrorFields(projectId: string, fields: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, raw] of Object.entries(fields)) {
    if (key === 'parentId') continue;
    assertSafeKey(key);
    const value = ensureString(raw);
    const resolved = resolveFieldId(projectId, key);
    if (resolved == null) {
      out[key] = value;
      continue;
    }
    const { fieldId, schema } = resolved;
    assertSafeKey(fieldId);
    out[fieldId] = value;
    out[`/attributes/${fieldId}`] = value;
    const displayName = schema?.displayName ?? schema?.title;
    if (displayName != null && displayName !== '') {
      assertSafeKey(displayName);
      const winner = fieldIndex(projectId).get(displayName);
      if (winner == null || winner === fieldId) out[displayName] = value;
    }
  }

  const content = out['/text'] ?? out.Name ?? out.Title;
  if (content != null && content !== '') {
    if (out.Name == null) out.Name = content;
    if (out.Title == null) out.Title = content;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Mutation event bus
// ---------------------------------------------------------------------------

export function onDataMutation(listener: MutationListener): () => void {
  mutationListeners.add(listener);
  return () => mutationListeners.delete(listener);
}

function emitMutation(event: DataMutationEvent): void {
  for (const listener of mutationListeners) {
    try {
      listener(event);
    } catch (err) {
      warnRuntime('Mutation listener failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('genesis-data-updated', { detail: { projectId: event.projectId } }));
  }
}

// ---------------------------------------------------------------------------
// Public CRUD
// ---------------------------------------------------------------------------

/**
 * Fetches ALL rows of a project as one FLAT array. The array is authoritative:
 * never filter by `parentId` to find data rows.
 */
export async function getNodes(projectId: string, options?: ClientOptions): Promise<GenesisNode[]> {
  assertProjectId(projectId);
  if (options?.signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
  await ensureHydrated();
  const rows = cache?.projects[projectId] ?? [];
  if (cache != null && cache.projects[projectId] == null) {
    warnRuntime('No local table for project id - returning empty table', { projectId });
  }
  return rows.map(cloneNode);
}

/** Creates a row and returns its generated id. */
export async function createNode(
  projectId: string,
  fields: NewNodeFields,
  options?: ClientOptions,
): Promise<string> {
  assertProjectId(projectId);
  if (options?.signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
  await ensureHydrated();
  if (!isRecord(fields)) throw new Error('Fields must be an object.');

  const project = (cache!.projects[projectId] = cache!.projects[projectId] ?? []);
  const node: GenesisNode = {
    id: newId(),
    parentId: typeof fields.parentId === 'string' && fields.parentId !== '' ? fields.parentId : null,
    fieldValues: mirrorFields(projectId, fields),
  };
  project.push(node);
  await persist();
  emitMutation({ type: 'created', projectId, nodeId: node.id, fields: node.fieldValues });
  return node.id;
}

/** Partially updates a row. Only the supplied fields change. */
export async function updateNode(
  projectId: string,
  nodeId: string,
  fields: Record<string, string>,
  options?: ClientOptions,
): Promise<void> {
  assertProjectId(projectId);
  if (typeof nodeId !== 'string' || nodeId.trim() === '') {
    throw new Error('Project ID and node ID cannot be empty');
  }
  if (options?.signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
  await ensureHydrated();
  if (!isRecord(fields)) throw new Error('Fields must be an object.');

  const row = (cache!.projects[projectId] ?? []).find((n) => n.id === nodeId);
  if (row == null) throw new Error(`Row ${nodeId} was not found in project ${projectId}.`);

  const mirrored = mirrorFields(projectId, fields);
  Object.assign(row.fieldValues, mirrored);
  await persist();
  emitMutation({ type: 'updated', projectId, nodeId, fields: mirrored });
}

/** Deletes a row. Missing rows are a no-op (idempotent delete). */
export async function deleteNode(
  projectId: string,
  nodeId: string,
  options?: ClientOptions,
): Promise<void> {
  assertProjectId(projectId);
  if (typeof nodeId !== 'string' || nodeId.trim() === '') {
    throw new Error('Project ID and node ID cannot be empty');
  }
  if (options?.signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
  await ensureHydrated();
  const rows = cache!.projects[projectId] ?? [];
  const next = rows.filter((n) => n.id !== nodeId);
  const changed = next.length !== rows.length;
  cache!.projects[projectId] = next;
  if (changed) await persist();
  if (changed) emitMutation({ type: 'deleted', projectId, nodeId });
}

// ---------------------------------------------------------------------------
// Workspace administration
// ---------------------------------------------------------------------------

/** All project ids known to the local database (seeded or created at runtime). */
export async function listProjectIds(): Promise<string[]> {
  await ensureHydrated();
  return Object.keys(cache!.projects).sort();
}

export async function getStorageStats(): Promise<StorageStats> {  await ensureHydrated();
  const db = cache!;
  const rows = Object.values(db.projects).reduce((sum, list) => sum + list.length, 0);
  return {
    spaceId: SPACE_ID,
    storageMode,
    projects: Object.keys(db.projects).length,
    rows,
    serializedBytes: byteLength(JSON.stringify(db)),
    localStorageMirrored,
  };
}

export async function exportWorkspace(): Promise<LocalDatabase> {
  await ensureHydrated();
  return JSON.parse(JSON.stringify(cache)) as LocalDatabase;
}

export async function importWorkspace(json: string): Promise<void> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (err) {
    throw new Error(`Import failed: ${err instanceof Error ? err.message : 'invalid JSON'}`);
  }
  assertSafeObject(parsed);
  if (!isValidDatabase(parsed)) {
    throw new Error('Import failed: the file is not a Genesis workspace database.');
  }
  cache = normalizeDatabase(parsed);
  fieldIndexCache.clear();
  await persist();
  emitMutation({ type: 'imported', projectId: '*' });
}

export async function resetToSeed(): Promise<void> {
  await ensureHydrated();
  cache = seedDatabase();
  fieldIndexCache.clear();
  await persist();
  emitMutation({ type: 'reset', projectId: '*' });
}

/** Test helper: clears in-memory state so the next read re-hydrates. */
export function __resetGenesisDataForTests(): void {
  cache = null;
  hydration = null;
  storageMode = 'memory';
  localStorageMirrored = false;
  localStorageDisabled = false;
  fieldIndexCache.clear();
  mutationListeners.clear();
}

export { SPACE_ID as GENESIS_SPACE_ID, MAX_LOCAL_STORAGE_BYTES };
