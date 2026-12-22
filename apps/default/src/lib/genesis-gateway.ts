/**
 * Low-level fetch helper for the Taskade gateway.
 *
 * A Genesis app reaches every gateway route at a RELATIVE `/api/taskade/*` path - the
 * Director proxy rewrites it to the real gateway endpoint and injects the gateway token
 * server-side, so the app never handles credentials. This helper centralises the same
 * robust parse + error handling used by `agent-chat/v2/client.ts` so the data + flow
 * helpers stay thin.
 *
 * Auth note: the gateway delegates per-row authorization to the app. If your app exposes
 * data per signed-in user, scope reads/writes yourself (e.g. with a user/owner field).
 */

import { getGatewayIdToken } from './gateway-auth';
import { logger } from './logger';

/**
 * Configuration for the gateway helpers.
 */
export interface ClientOptions {
  /** Base URL for API requests (defaults to relative paths). */
  baseUrl?: string;
  /** Per-attempt timeout. Defaults to 30s. */
  timeoutMs?: number;
  /**
   * Retries for idempotent requests (GET/HEAD) on network errors, 429 and 5xx.
   * Defaults to 2. Mutations are NEVER retried automatically.
   */
  retries?: number;
  /** Optional abort signal from the caller (e.g. component unmount). */
  signal?: AbortSignal;
}

/**
 * Standard gateway response envelope.
 */
export interface GatewayResponse<TPayload = undefined> {
  ok: boolean;
  payload?: TPayload;
}

/**
 * Typed gateway failure. `detail` may contain server text, so keep it out of
 * end-user copy (log it instead).
 */
export class GatewayError extends Error {
  readonly status?: number;
  readonly detail?: string;
  readonly retryable: boolean;

  constructor(message: string, options: { status?: number; detail?: string; retryable?: boolean; cause?: unknown } = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'GatewayError';
    this.status = options.status;
    this.detail = options.detail;
    this.retryable = options.retryable ?? false;
  }
}

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_GET_RETRIES = 2;
const MAX_RETRY_DELAY_MS = 4_000;

export function isEmptyString(value: string | null | undefined): boolean {
  return value == null || value.trim().length === 0;
}

function toPlainHeaders(
  existing: HeadersInit | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!existing) return out;
  if (existing instanceof Headers) {
    existing.forEach((v, k) => { out[k] = v; });
  } else if (Array.isArray(existing)) {
    for (const [k, v] of existing) {
      if (v != null) out[k] = String(v);
    }
  } else {
    for (const [k, v] of Object.entries(existing)) {
      if (v != null) out[k] = String(v);
    }
  }
  return out;
}

/** Combines a caller signal with a timeout, falling back when AbortSignal.any is unavailable. */
function withTimeout(signal: AbortSignal | null | undefined, timeoutMs: number): AbortSignal {
  const timeout =
    typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(timeoutMs)
      : (() => {
          const controller = new AbortController();
          setTimeout(() => controller.abort(), timeoutMs);
          return controller.signal;
        })();
  if (signal == null) return timeout;
  const anyFn = (AbortSignal as unknown as { any?: (signals: AbortSignal[]) => AbortSignal }).any;
  return typeof anyFn === 'function' ? anyFn([signal, timeout]) : signal;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryDelay(attempt: number): number {
  const exp = Math.min(MAX_RETRY_DELAY_MS, 300 * 2 ** attempt);
  return exp + Math.floor(Math.random() * 150);
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && (err.name === 'AbortError' || err.name === 'TimeoutError');
}

interface ParsedResponse {
  contentType: string;
  responseText: string;
}

async function readResponse(response: Response): Promise<ParsedResponse> {
  const contentType = response.headers.get('content-type') || '';
  const responseText = await response.text().catch(() => '');
  return { contentType, responseText };
}

/**
 * Performs a JSON request against `/api/taskade/<path>` and returns the parsed body.
 *
 * @throws {GatewayError} if the request fails or the response is not valid JSON.
 */
export async function gatewayRequest<TResponse>(
  path: string,
  init: RequestInit,
  options?: ClientOptions,
): Promise<TResponse> {
  const baseUrl = options?.baseUrl ?? '';
  const url = `${baseUrl}/api/taskade${path}`;
  const method = (init.method ?? 'GET').toUpperCase();
  const isIdempotent = method === 'GET' || method === 'HEAD';
  const maxRetries = isIdempotent ? Math.max(0, options?.retries ?? DEFAULT_GET_RETRIES) : 0;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const headers = toPlainHeaders(init.headers);
  headers['content-type'] = 'application/json';

  const idToken = getGatewayIdToken();
  if (idToken && !headers['authorization']) {
    headers['authorization'] = `Bearer ${idToken}`;
  }

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (attempt > 0) await sleep(retryDelay(attempt - 1));

    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        headers,
        signal: withTimeout(options?.signal ?? init.signal, timeoutMs),
      });
    } catch (err) {
      lastError = err;
      if (isAbortError(err)) {
        throw new GatewayError('The request to the leave-liability service timed out.', {
          retryable: true,
          cause: err,
        });
      }
      logger.warn('Gateway network error', { path, method, attempt });
      if (attempt < maxRetries) continue;
      throw new GatewayError('Could not reach the leave-liability service.', {
        retryable: true,
        cause: err,
      });
    }

    const { contentType, responseText } = await readResponse(response);

    if (!response.ok) {
      const error = new GatewayError(`Taskade gateway request failed (HTTP ${response.status}).`, {
        status: response.status,
        detail: responseText.slice(0, 500),
        retryable: isRetryableStatus(response.status),
      });
      if (attempt < maxRetries && isRetryableStatus(response.status)) {
        lastError = error;
        logger.warn('Gateway request will retry', { path, method, status: response.status, attempt });
        continue;
      }
      throw error;
    }

    if (!contentType.includes('application/json')) {
      throw new GatewayError('The leave-liability service returned an unexpected response format.', {
        status: response.status,
        detail: `Expected JSON, got ${contentType || 'no content type'}. ${responseText.slice(0, 100)}`,
        retryable: false,
      });
    }

    try {
      return JSON.parse(responseText) as TResponse;
    } catch (err) {
      throw new GatewayError('The leave-liability service returned malformed data.', {
        status: response.status,
        detail: responseText.slice(0, 200),
        retryable: false,
        cause: err,
      });
    }
  }

  throw new GatewayError('The leave-liability service request failed.', {
    retryable: true,
    cause: lastError,
  });
}
