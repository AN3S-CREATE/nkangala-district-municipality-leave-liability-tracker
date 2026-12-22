/** Date helpers that never render "Invalid Date" and default to South African time. */

export const SA_TIME_ZONE = 'Africa/Johannesburg';

export function toDate(value: unknown): Date | null {
  if (value == null || value === '') return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** en-ZA date (yyyy/mm/dd in practice) or the fallback for missing/invalid input. */
export function formatDateSafe(value: unknown, fallback = '—'): string {
  const date = toDate(value);
  if (date == null) return fallback;
  try {
    return date.toLocaleDateString('en-ZA', { timeZone: SA_TIME_ZONE });
  } catch {
    return fallback;
  }
}

export function formatDateTimeSafe(value: unknown, fallback = '—'): string {
  const date = toDate(value);
  if (date == null) return fallback;
  try {
    return date.toLocaleString('en-ZA', { timeZone: SA_TIME_ZONE });
  } catch {
    return fallback;
  }
}

/** YYYY-MM-DD in South African local time (the audit log's calendar day). */
export function todayInSouthAfrica(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: SA_TIME_ZONE }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}
