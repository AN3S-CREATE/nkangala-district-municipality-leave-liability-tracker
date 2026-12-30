/**
 * Local stand-in for the Genesis client package.
 *
 * `GenesisClient.proxy()` resolves `{{secret}}` placeholders from
 * `.env.local` (`VITE_SECRET_<ALIAS>`) or the local secret vault, then performs
 * the request through the bounded-egress guard. Secret values and
 * Authorization headers are never logged.
 */
import { assertEgressAllowed, EgressBlockedError, guardedFetch } from './local-egress';
import {
  getSecret,
  hasUnresolvedSecret,
  normalizeSecretAlias,
  resolveSecretTemplate,
} from './local-secrets';

export interface GenesisClientOptions {
  spaceId?: string;
}

export interface ProxyRequest {
  /** Alias used for a bare `{{secret}}` placeholder. */
  secretAlias: string;
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
}

const CONNECTION_TIMEOUT_MS = 15_000;

function resolveDeep(value: unknown, alias: string): unknown {
  if (typeof value === 'string') return resolveSecretTemplate(value, alias);
  if (Array.isArray(value)) return value.map((item) => resolveDeep(item, alias));
  if (value != null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      out[key] = resolveDeep(item, alias);
    }
    return out;
  }
  return value;
}

export class GenesisClient {
  readonly spaceId?: string;

  constructor(options: GenesisClientOptions = {}) {
    this.spaceId = options.spaceId;
  }

  /**
   * Proxies a request with local secret substitution.
   * Returns a normal Response (2xx and non-2xx alike) so callers branch on `res.ok`.
   */
  async proxy(request: ProxyRequest): Promise<Response> {
    if (request == null || typeof request.url !== 'string' || request.url.trim() === '') {
      throw new Error('proxy() requires a url.');
    }
    const alias = normalizeSecretAlias(request.secretAlias ?? '');
    const url = resolveSecretTemplate(request.url, alias);
    if (hasUnresolvedSecret(url)) {
      throw new Error(`Secret "${alias}" is not configured. Add it in Local Settings or .env.local.`);
    }
    try {
      assertEgressAllowed(url);
    } catch (err) {
      if (err instanceof EgressBlockedError) throw err;
      throw err;
    }

    const headers: Record<string, string> = {};
    for (const [key, value] of Object.entries(request.headers ?? {})) {
      headers[key] = resolveSecretTemplate(String(value), alias);
      if (hasUnresolvedSecret(headers[key])) {
        throw new Error(`Secret "${alias}" is not configured. Add it in Local Settings or .env.local.`);
      }
    }

    let body: BodyInit | undefined;
    if (request.body != null) {
      const resolved = resolveDeep(request.body, alias);
      if (typeof resolved === 'string') body = resolved;
      else {
        body = JSON.stringify(resolved);
        if (!Object.keys(headers).some((h) => h.toLowerCase() === 'content-type')) {
          headers['content-type'] = 'application/json';
        }
      }
    }

    return guardedFetch(url, {
      method: (request.method ?? 'GET').toUpperCase(),
      headers,
      body,
      signal: AbortSignal.timeout(CONNECTION_TIMEOUT_MS),
    });
  }
}

export function createGenesisClient(options: GenesisClientOptions = {}): GenesisClient {
  return new GenesisClient(options);
}

/** Exposed for the Settings panel: reports whether an alias resolves, never the value. */
export function hasSecret(alias: string): boolean {
  return getSecret(alias) != null;
}

export default GenesisClient;
