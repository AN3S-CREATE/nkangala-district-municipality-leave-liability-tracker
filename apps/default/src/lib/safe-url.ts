/**
 * URL transform for rendered markdown/HTML.
 *
 * Rendering a remote image or link can trigger an outbound request without any
 * app code calling fetch(). This transform keeps the bounded-egress policy:
 * relative/local/blob/data URLs always pass; remote http(s) URLs are blanked
 * unless the operator enabled external egress in Local Settings.
 */
import { getLocalSettings } from './local-settings';

const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function boundedUrlTransform(url: string): string {
  if (url == null || url === '') return url;
  const trimmed = url.trim();

  // Pure fragments and obviously local paths never leave the machine.
  if (trimmed.startsWith('#')) return trimmed;
  if (trimmed.startsWith('/media/')) return trimmed;

  try {
    const parsed = new URL(trimmed, 'http://localhost');
    if (parsed.protocol === 'blob:' || parsed.protocol === 'data:') return trimmed;
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      // mailto:, tel: etc. do not fetch on render.
      return /^(mailto|tel):/i.test(trimmed) ? trimmed : '';
    }
    if (LOOPBACK.has(parsed.hostname.toLowerCase())) return trimmed;
    return getLocalSettings().allowExternalEgress ? trimmed : '';
  } catch {
    return '';
  }
}
