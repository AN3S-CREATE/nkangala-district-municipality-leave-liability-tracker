import { EmployeeValidationError } from '@/lib/leaveLogic';

interface GatewayErrorLike {
  name: string;
  status?: number;
  retryable?: boolean;
}

/** Structural check so this module stays free of the gateway/React import chain. */
function isGatewayError(err: unknown): err is GatewayErrorLike {
  return err instanceof Error && err.name === 'GatewayError';
}

/**
 * Maps an internal error to copy that is safe to show an end user.
 * Technical detail (status codes, gateway bodies, stack traces) stays in logs.
 */
export function userFacingError(err: unknown, fallback: string): string {
  if (err instanceof EmployeeValidationError) return err.message;
  if (isGatewayError(err)) {
    if (err.status === 401 || err.status === 403) {
      return 'You are not authorized to access this municipal record. Please sign in again.';
    }
    if (err.status === 404) return 'The requested municipal record could not be found.';
    if (err.status === 429) return 'Too many requests. Please wait a moment and try again.';
    if (err.retryable || err.status == null || err.status >= 500) {
      return 'The municipal service is temporarily unavailable. Please try again shortly.';
    }
    return 'The municipal service could not complete the request.';
  }
  if (err instanceof Error && err.name === 'AbortError') return 'The request was cancelled.';
  return fallback;
}
