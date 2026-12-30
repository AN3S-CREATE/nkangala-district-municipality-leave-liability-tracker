/**
 * Bounded egress guard.
 *
 * Default policy: only loopback hosts are reachable. Any other host requires
 * an explicit `allowExternalEgress` opt-in in the Local Settings panel.
 * Requests that violate the policy fail fast with a clear, non-secret error.
 */
import { getLocalSettings } from './local-settings';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname.toLowerCase());
}

export class EgressBlockedError extends Error {
  constructor(readonly hostname: string) {
    super(
      `Network access to "${hostname}" is blocked. Enable "Allow external network access" in Local Settings to permit it.`,
    );
    this.name = 'EgressBlockedError';
  }
}

/** Throws unless the URL is loopback or external egress was explicitly enabled. */
export function assertEgressAllowed(target: string | URL): URL {
  const url = target instanceof URL ? target : new URL(target);
  // blob:/data: never leave the machine - they are in-memory resources.
  if (url.protocol === 'blob:' || url.protocol === 'data:') return url;
  if (isLoopbackHost(url.hostname)) return url;
  if (getLocalSettings().allowExternalEgress) return url;
  throw new EgressBlockedError(url.hostname);
}

/** fetch() wrapped with the bounded-egress policy. */
export async function guardedFetch(
  input: string | URL,
  init?: RequestInit,
): Promise<Response> {
  const url = assertEgressAllowed(input);
  return fetch(url, init);
}
