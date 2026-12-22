import { useEffect } from 'react';
import { logger } from '@/lib/logger';

/**
 * Last-resort capture for errors that escape React boundaries: window errors
 * and unhandled promise rejections. They are logged with the shared redacting
 * logger so a browser console (or future log drain) still has the evidence.
 */
export function useGlobalErrorLogging(): void {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      logger.error('Unhandled window error', {
        error: event.error ?? event.message,
        source: event.filename,
        line: event.lineno,
      });
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      logger.error('Unhandled promise rejection', { error: event.reason });
    };

    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);
}
