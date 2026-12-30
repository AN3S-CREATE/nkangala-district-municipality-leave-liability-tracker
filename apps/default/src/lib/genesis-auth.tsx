/**
 * Offline Genesis authentication.
 *
 * Standalone mode is single-tenant local operator access. Multi-profile
 * switching can be enabled in Local Settings; until then the active operator
 * profile from settings is used automatically.
 *
 * API-compatible with the previous OIDC surface used by App.tsx:
 * `user.profile.{sub,name,email,preferred_username}`, `isLoading`,
 * `isAuthenticated`, `error`, `signinRedirect`, `signoutRedirect`, `removeUser`.
 */
import * as React from 'react';
import {
  getActiveProfile,
  getLocalSettings,
  subscribeLocalSettings,
  type LocalProfile,
  type LocalSettings,
} from './local-settings';

const SESSION_KEY = 'genesis:auth:session';
const SIGNED_OUT = '__signed_out__';

export interface AuthProfile {
  sub: string;
  name: string;
  email: string;
  preferred_username: string;
  role: string;
  division: string;
}

export interface AuthUser {
  profile: AuthProfile;
}

export interface GenesisAuthState {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  error: unknown;
  signinRedirect: () => Promise<void>;
  signoutRedirect: () => Promise<void>;
  removeUser: () => Promise<void>;
}

function readSession(): string | null {
  try {
    if (typeof window === 'undefined' || window.localStorage == null) return null;
    return window.localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

function writeSession(value: string): void {
  try {
    if (typeof window === 'undefined' || window.localStorage == null) return;
    window.localStorage.setItem(SESSION_KEY, value);
  } catch {
    // Session persistence is best-effort.
  }
}

function toProfile(profile: LocalProfile): AuthProfile {
  return {
    sub: profile.id,
    name: profile.name,
    email: profile.email,
    preferred_username: profile.email !== '' ? profile.email.split('@')[0] : profile.id,
    role: profile.role,
    division: profile.division,
  };
}

/**
 * Resolves the signed-in profile:
 * - multi-profile off: always the active settings profile (single tenant).
 * - multi-profile on: the stored session profile, or nobody until sign-in.
 * - an explicit sign-out wins until the user signs back in.
 */
function resolveUser(settings: LocalSettings, session: string | null): AuthUser | null {
  if (session === SIGNED_OUT) return null;
  if (!settings.multiProfile) return { profile: toProfile(getActiveProfile(settings)) };
  const profile =
    settings.profiles.find((p) => p.id === session) ?? settings.profiles.find((p) => p.id === settings.activeProfileId);
  return profile == null ? null : { profile: toProfile(profile) };
}

function useGenesisAuthState(): GenesisAuthState {
  const [settings, setSettings] = React.useState<LocalSettings>(() => getLocalSettings());
  const [session, setSession] = React.useState<string | null>(() => readSession());
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<unknown>(null);

  React.useEffect(() => {
    const unsubscribe = subscribeLocalSettings((next) => setSettings(next));
    setIsLoading(false);
    return unsubscribe;
  }, []);

  const user = React.useMemo(() => resolveUser(settings, session), [settings, session]);

  const signinRedirect = React.useCallback(async () => {
    const profile = getActiveProfile(getLocalSettings());
    writeSession(profile.id);
    setSession(profile.id);
    setError(null);
  }, []);

  const signoutRedirect = React.useCallback(async () => {
    writeSession(SIGNED_OUT);
    setSession(SIGNED_OUT);
  }, []);

  const removeUser = React.useCallback(async () => {
    writeSession(SIGNED_OUT);
    setSession(SIGNED_OUT);
    setError(null);
  }, []);

  return {
    user,
    isLoading,
    isAuthenticated: user != null,
    error,
    signinRedirect,
    signoutRedirect,
    removeUser,
  };
}

const AuthContext = React.createContext<GenesisAuthState | null>(null);

export function GenesisAuth({ children }: { children: React.ReactNode }) {
  const state = useGenesisAuthState();
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth(): GenesisAuthState {
  const context = React.useContext(AuthContext);
  if (context == null) {
    throw new Error('useAuth must be used inside <GenesisAuth>.');
  }
  return context;
}
