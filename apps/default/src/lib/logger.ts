/**
 * Small structured logger for the app shell.
 *
 * Goals:
 * - One consistent line format with a session/correlation id.
 * - Never log personal data (names, employee ids, e-mail addresses, tokens).
 * - Preview builds keep debug output; published builds keep info and above.
 *
 * This is intentionally dependency-free: the Genesis runtime has no server
 * component in this repo, so logs go to the browser console and to the
 * Taskade lifecycle logger when it is injected in preview.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogContext {
  [key: string]: unknown;
}

const LEVEL_WEIGHT: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const REDACTED = '[redacted]';
const MAX_DEPTH = 4;
const MAX_STRING = 300;

/** Keys whose values are personal data or credentials and must never be logged. */
const SENSITIVE_KEY = /^(employeeId|employeeName|name|fullName|email|owner|ownerId|sub|userId|token|idToken|accessToken|refreshToken|authorization|password|secret|apiKey)$/i;
const SENSITIVE_SUFFIX = /(Name|Email|Token|Secret|Password)$/;

function createSessionId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().slice(0, 8);
    }
  } catch {
    // fall through
  }
  return Math.random().toString(36).slice(2, 10);
}

const SESSION_ID = createSessionId();

function isPreview(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as { __TASKADE_APP_LIFECYCLE_LOGGER__?: unknown };
  return w.__TASKADE_APP_LIFECYCLE_LOGGER__ != null;
}

function redact(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) return '[depth-limit]';
  if (typeof value === 'string') {
    return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean' || value == null) return value;
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redact(v, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value as Record<string, unknown>).slice(0, 30)) {
      if (SENSITIVE_KEY.test(key) || SENSITIVE_SUFFIX.test(key)) {
        out[key] = REDACTED;
      } else {
        out[key] = redact(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

function emit(level: LogLevel, message: string, context?: LogContext): void {
  if (level === 'debug' && !isPreview()) return;
  const payload = {
    level,
    message,
    session: SESSION_ID,
    at: new Date().toISOString(),
    ...(context ? { context: redact(context) as Record<string, unknown> } : {}),
  };
  const method = level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'log';
  try {
    console[method](`[leave-liability] ${message}`, payload);
  } catch {
    // Logging must never break the app.
  }
}

export const logger = {
  debug: (message: string, context?: LogContext) => emit('debug', message, context),
  info: (message: string, context?: LogContext) => emit('info', message, context),
  warn: (message: string, context?: LogContext) => emit('warn', message, context),
  error: (message: string, context?: LogContext) => emit('error', message, context),
  sessionId: SESSION_ID,
};

export { LEVEL_WEIGHT };
