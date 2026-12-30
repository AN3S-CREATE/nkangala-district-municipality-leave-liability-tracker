/**
 * Test-only fake browser storage.
 *
 * The local standalone modules feature-detect `window.localStorage`, so tests
 * can exercise the real fallback code paths in Node by installing this shim.
 */
export interface FakeStorage {
  localStorage: Storage;
  restore: () => void;
}

export function installFakeWindow(options: { quotaBytes?: number } = {}): FakeStorage {
  const map = new Map<string, string>();
  const quota = options.quotaBytes;

  const localStorage = {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      const stringValue = String(value);
      if (quota != null) {
        const total =
          [...map.entries()].reduce(
            (sum, [k, v]) => (k === key ? sum : sum + k.length + v.length),
            0,
          ) +
          key.length +
          stringValue.length;
        if (total > quota) {
          const error = new Error('The quota has been exceeded.');
          error.name = 'QuotaExceededError';
          throw error;
        }
      }
      map.set(key, stringValue);
    },
  } as Storage;

  const globalObject = globalThis as unknown as { window?: unknown };
  const previous = globalObject.window;
  globalObject.window = {
    localStorage,
    dispatchEvent: () => true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };

  return {
    localStorage,
    restore: () => {
      if (previous === undefined) delete globalObject.window;
      else globalObject.window = previous;
      map.clear();
    },
  };
}
