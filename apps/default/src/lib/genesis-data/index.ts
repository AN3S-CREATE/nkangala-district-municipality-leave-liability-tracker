/**
 * Genesis Data SDK - the canonical data path for this standalone app.
 *
 * Backed by the local Tri-Key engine: IndexedDB primary, memory cache, and a
 * localStorage fallback hydrated from `src/data/seed.json` on first run.
 * `getNodes` returns ALL rows as one flat array (never filter by `parentId`);
 * read fields with `getFieldValue` / `getFieldNumber` (multi-key fallback +
 * numeric coercion), not by indexing `fieldValues` directly.
 *
 * @example
 * ```typescript
 * import { getNodes, createNode, updateNode, getFieldValue, getFieldNumber } from '@/lib/genesis-data';
 *
 * const rows = await getNodes(projectId);
 * const names = rows.map((row) => getFieldValue(row, 'Name'));
 * const total = rows.reduce((sum, row) => sum + (getFieldNumber(row, 'Amount') ?? 0), 0);
 * await createNode(projectId, { Name: 'Maria', Status: 'New' });
 * await updateNode(projectId, rows[0].id, { Status: 'Contacted' });
 * ```
 */
export type { GenesisNode, NewNodeFields, ClientOptions, DataMutationEvent, StorageStats } from './client';
export {
  getNodes,
  createNode,
  updateNode,
  deleteNode,
  initializeGenesisData,
  onDataMutation,
  listProjectIds,
  getStorageStats,
  exportWorkspace,
  importWorkspace,
  resetToSeed,
  GENESIS_SPACE_ID,
  MAX_LOCAL_STORAGE_BYTES,
} from './client';
export { getFieldValue, getFieldNumber } from './fields';
