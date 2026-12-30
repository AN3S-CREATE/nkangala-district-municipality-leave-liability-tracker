import { useCallback, useEffect, useState } from 'react';
import { getNodes, type GenesisNode } from '@/lib/genesis-data';
import { logger } from '@/lib/logger';
import { userFacingError } from '@/lib/userFacingError';

export interface ProjectNodesState {
  nodes: GenesisNode[];
  isLoading: boolean;
  error: string | null;
  retry: () => void;
}

interface CacheEntry {
  at: number;
  nodes: GenesisNode[];
}

/**
 * Short-lived cache so switching document tabs does not refetch the same
 * project on every mount. A retry bypasses and refreshes it.
 */
const CACHE_TTL_MS = 60_000;
const cache = new Map<string, CacheEntry>();

// Any local write invalidates the short-lived read cache so document panels
// never show pre-mutation rows after a flow or settings import.
if (typeof window !== 'undefined') {
  window.addEventListener('genesis-data-updated', () => cache.clear());
}

/** Test/debug helper: drop cached project rows. */
export function clearProjectNodesCache(): void {
  cache.clear();
}

/**
 * Loads a Taskade project's rows through the authenticated gateway helper.
 *
 * The document panels previously hand-rolled their own fetch calls,
 * which skipped the bearer id_token used for per-user row scoping and
 * duplicated loading/error/cancel logic four times. This hook is the single
 * data path for read-only project views.
 */
export function useProjectNodes(projectId: string): ProjectNodesState {
  const [nodes, setNodes] = useState<GenesisNode[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const retry = useCallback(() => {
    cache.delete(projectId);
    setReloadKey((k) => k + 1);
  }, [projectId]);

  useEffect(() => {
    const cached = cache.get(projectId);
    if (cached != null && Date.now() - cached.at < CACHE_TTL_MS) {
      setNodes(cached.nodes);
      setError(null);
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    getNodes(projectId, { signal: controller.signal })
      .then((rows) => {
        if (cancelled) return;
        cache.set(projectId, { at: Date.now(), nodes: rows });
        setNodes(rows);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        logger.error('Project rows failed to load', { projectId, error: err });
        setError(userFacingError(err, 'Could not load records from the municipal service.'));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [projectId, reloadKey]);

  return { nodes, isLoading, error, retry };
}
