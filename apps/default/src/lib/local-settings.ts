/**
 * Local standalone settings + operator profile store.
 *
 * Everything is stored on this workstation (localStorage). Nothing is sent
 * anywhere. Values are validated on read so a hand-edited or corrupted entry
 * can never crash the app.
 */

export interface LocalProfile {
  id: string;
  name: string;
  email: string;
  role: string;
  division: string;
}

export interface LocalSettings {
  /** When false, chat answers offline without contacting a local model. */
  llmEnabled: boolean;
  /** OpenAI-compatible base URL, e.g. http://localhost:11434/v1 */
  llmBaseUrl: string;
  /** Model id sent to the local endpoint. */
  llmModel: string;
  /** Explicit opt-in before any non-loopback network request is allowed. */
  allowExternalEgress: boolean;
  /** Enables the profile switcher in Settings. */
  multiProfile: boolean;
  activeProfileId: string;
  profiles: LocalProfile[];
}

export const SETTINGS_STORAGE_KEY = 'genesis:settings';

export const DEFAULT_PROFILE_ID = 'local-operator';

const DEFAULT_PROFILE: LocalProfile = {
  id: DEFAULT_PROFILE_ID,
  name: 'Local Operator',
  email: 'operator@localhost',
  role: 'HR Administrator',
  division: 'Corporate Services',
};

export const DEFAULT_SETTINGS: LocalSettings = {
  llmEnabled: true,
  llmBaseUrl: 'http://localhost:11434/v1',
  llmModel: 'llama3.2',
  allowExternalEgress: false,
  multiProfile: false,
  activeProfileId: DEFAULT_PROFILE_ID,
  profiles: [DEFAULT_PROFILE],
};

type Listener = (settings: LocalSettings) => void;
const listeners = new Set<Listener>();

function storageAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage != null;
  } catch {
    return false;
  }
}

function sanitizeBaseUrl(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') return DEFAULT_SETTINGS.llmBaseUrl;
  const trimmed = value.trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return DEFAULT_SETTINGS.llmBaseUrl;
    return trimmed;
  } catch {
    return DEFAULT_SETTINGS.llmBaseUrl;
  }
}

function sanitizeProfile(raw: unknown, index: number): LocalProfile | null {
  if (raw == null || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id !== '' ? obj.id : `profile-${index + 1}`;
  return {
    id,
    name: typeof obj.name === 'string' && obj.name !== '' ? obj.name : `Operator ${index + 1}`,
    email: typeof obj.email === 'string' ? obj.email : 'operator@localhost',
    role: typeof obj.role === 'string' ? obj.role : 'HR Administrator',
    division: typeof obj.division === 'string' ? obj.division : 'Corporate Services',
  };
}

/** Reads + validates settings; always returns a complete, usable object. */
export function getLocalSettings(): LocalSettings {
  if (!storageAvailable()) return { ...DEFAULT_SETTINGS };
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw == null) return { ...DEFAULT_SETTINGS };
    const parsed: unknown = JSON.parse(raw);
    if (parsed == null || typeof parsed !== 'object') return { ...DEFAULT_SETTINGS };
    const obj = parsed as Record<string, unknown>;
    const profiles = Array.isArray(obj.profiles)
      ? obj.profiles.map(sanitizeProfile).filter((p): p is LocalProfile => p != null)
      : [];
    const safeProfiles = profiles.length > 0 ? profiles : [{ ...DEFAULT_PROFILE }];
    const activeProfileId =
      typeof obj.activeProfileId === 'string' && safeProfiles.some((p) => p.id === obj.activeProfileId)
        ? obj.activeProfileId
        : safeProfiles[0].id;
    return {
      llmEnabled: obj.llmEnabled !== false,
      llmBaseUrl: sanitizeBaseUrl(obj.llmBaseUrl),
      llmModel:
        typeof obj.llmModel === 'string' && obj.llmModel.trim() !== ''
          ? obj.llmModel.trim()
          : DEFAULT_SETTINGS.llmModel,
      allowExternalEgress: obj.allowExternalEgress === true,
      multiProfile: obj.multiProfile === true,
      activeProfileId,
      profiles: safeProfiles,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveLocalSettings(next: LocalSettings): LocalSettings {
  const sanitized: LocalSettings = {
    ...next,
    llmEnabled: next.llmEnabled !== false,
    llmBaseUrl: sanitizeBaseUrl(next.llmBaseUrl),
    llmModel: next.llmModel.trim() || DEFAULT_SETTINGS.llmModel,
    allowExternalEgress: next.allowExternalEgress === true,
    multiProfile: next.multiProfile === true,
    profiles: next.profiles.length > 0 ? next.profiles : [{ ...DEFAULT_PROFILE }],
    activeProfileId: '',
  };
  const active = sanitized.profiles.find((p) => p.id === next.activeProfileId) ?? sanitized.profiles[0];
  sanitized.activeProfileId = active.id;

  if (storageAvailable()) {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Settings are a convenience; the app still runs with in-memory values.
    }
  }
  for (const listener of listeners) {
    try {
      listener(sanitized);
    } catch {
      // A broken listener must never break the settings write.
    }
  }
  return sanitized;
}

export function subscribeLocalSettings(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getActiveProfile(settings: LocalSettings = getLocalSettings()): LocalProfile {
  return settings.profiles.find((p) => p.id === settings.activeProfileId) ?? settings.profiles[0];
}
