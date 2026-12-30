/**
 * Shiki highlighter - fully local singleton.
 *
 * Uses `@shikijs/core` with two statically imported themes and no language
 * grammars: unknown languages fall back to plaintext. This keeps the app
 * completely offline (no CDN fetches) and the bundle small.
 */
import type { HighlighterCore } from '@shikijs/core';
import { createHighlighterCore } from '@shikijs/core';
import { createJavaScriptRegexEngine } from '@shikijs/engine-javascript';
import githubDark from '@shikijs/themes/github-dark';
import githubLight from '@shikijs/themes/github-light';

export type { ThemedToken } from '@shikijs/core';

export type BundledLanguage = string;

let highlighterPromise: Promise<HighlighterCore> | null = null;

function getOrCreateHighlighter(): Promise<HighlighterCore> {
  if (highlighterPromise == null) {
    highlighterPromise = createHighlighterCore({
      themes: [githubLight, githubDark],
      langs: [],
      engine: createJavaScriptRegexEngine(),
    });
  }
  return highlighterPromise;
}

/**
 * Returns the shared highlighter. `language` is accepted for API
 * compatibility; without bundled grammars callers should fall back to
 * `"text"` when `getLoadedLanguages()` does not include it.
 */
export async function getHighlighter(_language: string): Promise<HighlighterCore> {
  return getOrCreateHighlighter();
}
