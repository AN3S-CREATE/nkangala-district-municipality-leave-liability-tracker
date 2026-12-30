/**
 * Secret resolution for the local proxy shim.
 *
 * Sources, in order:
 * 1. Vite env: VITE_SECRET_<ALIAS> from .env.local (never committed).
 * 2. The local secret vault (localStorage `genesis:secrets`), managed from the
 *    Settings panel.
 *
 * Values are NEVER logged, embedded in seed data, or written to the migration
 * manifest. Only aliases are ever listed.
 */

export const SECRETS_STORAGE_KEY = 'genesis:secrets';

export function normalizeSecretAlias(alias: string): string {
  return alias
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function readVault(): Record<string, string> {
  try {
    if (typeof window === 'undefined' || window.localStorage == null) return {};
    const raw = window.localStorage.getItem(SECRETS_STORAGE_KEY);
    if (raw == null) return {};
    const parsed: unknown = JSON.parse(raw);
    if (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string' && key !== '__proto__' && key !== 'constructor' && key !== 'prototype') {
        out[key] = value;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeVault(vault: Record<string, string>): void {
  try {
    if (typeof window === 'undefined' || window.localStorage == null) return;
    window.localStorage.setItem(SECRETS_STORAGE_KEY, JSON.stringify(vault));
  } catch {
    // A full quota must not break the caller; the secret simply will not persist.
  }
}

function envSecret(alias: string): string | undefined {
  const key = `VITE_SECRET_${normalizeSecretAlias(alias)}`;
  const env = (import.meta as unknown as { env?: Record<string, unknown> }).env;
  const value = env?.[key];
  return typeof value === 'string' && value !== '' ? value : undefined;
}

export function getSecret(alias: string): string | undefined {
  const normalized = normalizeSecretAlias(alias);
  if (normalized === '') return undefined;
  const fromEnv = envSecret(normalized);
  if (fromEnv != null) return fromEnv;
  return readVault()[normalized];
}

export function setSecret(alias: string, value: string): void {
  const normalized = normalizeSecretAlias(alias);
  if (normalized === '') return;
  const vault = readVault();
  if (value === '') delete vault[normalized];
  else vault[normalized] = value;
  writeVault(vault);
}

export function deleteSecret(alias: string): void {
  setSecret(alias, '');
}

/** Aliases only - never the values. */
export function listSecretAliases(): string[] {
  const aliases = new Set(Object.keys(readVault()));
  const env = (import.meta as unknown as { env?: Record<string, unknown> }).env ?? {};
  for (const key of Object.keys(env)) {
    if (key.startsWith('VITE_SECRET_')) aliases.add(key.slice('VITE_SECRET_'.length));
  }
  return [...aliases].sort();
}

/**
 * Replaces `{{secret}}` (default alias) and `{{secret:alias}}` placeholders.
 * Unknown placeholders are left untouched so the failure is visible, not silent.
 */
export function resolveSecretTemplate(value: string, defaultAlias?: string): string {
  return value.replace(/\{\{\s*secret(?::([A-Za-z0-9_-]+))?\s*\}\}/g, (match, explicit?: string) => {
    const alias = explicit ?? defaultAlias;
    if (alias == null || alias === '') return match;
    const secret = getSecret(alias);
    return secret ?? match;
  });
}

/** True when a string still contains an unresolved secret placeholder. */
export function hasUnresolvedSecret(value: string): boolean {
  return /\{\{\s*secret(?::[A-Za-z0-9_-]+)?\s*\}\}/.test(value);
}
