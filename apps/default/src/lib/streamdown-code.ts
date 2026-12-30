/**
 * Streamdown code-highlighter plugin backed by the local Shiki singleton.
 *
 * No language grammars are fetched at runtime: unknown languages render as
 * plaintext, keeping the app fully offline.
 *
 * Uses the same singleton highlighter as `@/lib/shiki`.
 */
import type { HighlighterCore } from "@shikijs/core";
import type {
  CodeHighlighterPlugin,
  HighlightOptions,
  HighlightResult,
  HighlightToken,
  ThemeInput,
} from "streamdown";
import { getHighlighter } from "./shiki";

// Re-use the theme names from the shared shiki singleton
const THEMES = ["github-light", "github-dark"] as const;

// Cache: key → tokens result
const cache = new Map<string, HighlightResult>();

// In-flight subscribers for async results
const subscribers = new Map<string, Set<(result: HighlightResult) => void>>();

function cacheKey(code: string, language: string, themes: [string, string]): string {
  const start = code.slice(0, 100);
  const end = code.length > 100 ? code.slice(-100) : "";
  return `${language}:${themes[0]}:${themes[1]}:${code.length}:${start}:${end}`;
}

function themeNames(themes: [ThemeInput, ThemeInput]): [string, string] {
  const name = (t: ThemeInput) =>
    typeof t === "string" ? t : (t as { name?: string })?.name ?? "custom";
  return [name(themes[0]), name(themes[1])];
}

/** Local code highlighter plugin for Streamdown. */
export const code: CodeHighlighterPlugin = {
  name: "shiki" as const,
  type: "code-highlighter" as const,

  supportsLanguage(_language: string): boolean {
    // Accept all languages - unknown ones fall back to plaintext.
    return true;
  },

  getSupportedLanguages(): string[] {
    // No grammars are bundled; the highlighter renders plaintext.
    return [];
  },

  getThemes(): [ThemeInput, ThemeInput] {
    return [THEMES[0] as ThemeInput, THEMES[1] as ThemeInput];
  },

  highlight(options: HighlightOptions, callback?: (result: HighlightResult) => void): HighlightResult | null {
    const { code: src, language } = options;
    const names = themeNames(options.themes);
    const key = cacheKey(src, language, names);

    // Return cached result if available
    const cached = cache.get(key);
    if (cached) return cached;

    // Register callback for async notification
    if (callback) {
      if (!subscribers.has(key)) {
        subscribers.set(key, new Set());
      }
      subscribers.get(key)!.add(callback);
    }

    // Fire-and-forget async highlight
    getHighlighter(language)
      .then((highlighter: HighlighterCore) => {
        const langToUse = highlighter.getLoadedLanguages().includes(language) ? language : "text";

        const result = highlighter.codeToTokens(src, {
          lang: langToUse,
          themes: {
            light: names[0],
            dark: names[1],
          },
        });

        // Shiki's ThemedToken is structurally compatible with Streamdown's
        // HighlightToken; the cast bridges the two nominal type families.
        const tokenized: HighlightResult = {
          bg: result.bg ?? undefined,
          fg: result.fg ?? undefined,
          tokens: result.tokens as unknown as HighlightToken[][],
        };

        cache.set(key, tokenized);

        // Notify subscribers
        const subs = subscribers.get(key);
        if (subs) {
          for (const sub of subs) {
            sub(tokenized);
          }
          subscribers.delete(key);
        }
      })
      .catch((error: unknown) => {
        console.error("[streamdown-code] Failed to highlight:", error);
        subscribers.delete(key);
      });

    // Not ready yet - Streamdown will show unhighlighted code
    return null;
  },
};
