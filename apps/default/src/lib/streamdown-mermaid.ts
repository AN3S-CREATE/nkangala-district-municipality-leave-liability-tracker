/**
 * Offline Mermaid fallback for Streamdown.
 *
 * No diagram engine is loaded from a CDN. Diagrams render as a readable,
 * syntax-safe SVG preview of their source, so the app stays 100% offline.
 */
import type { DiagramPlugin } from 'streamdown';

interface MermaidConfig {
  startOnLoad?: boolean;
  theme?: string;
  securityLevel?: string;
  fontFamily?: string;
  suppressErrorRendering?: boolean;
  [key: string]: unknown;
}

interface MermaidInstance {
  initialize: (config: MermaidConfig) => void;
  render: (id: string, source: string) => Promise<{ svg: string }>;
}

const DEFAULT_CONFIG: MermaidConfig = {
  startOnLoad: false,
  theme: 'default',
  securityLevel: 'strict',
  fontFamily: 'monospace',
  suppressErrorRendering: true,
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function renderPreview(id: string, source: string): { svg: string } {
  const lines = source.replace(/\r\n?/g, '\n').split('\n').slice(0, 40);
  const lineHeight = 18;
  const width = 820;
  const height = 56 + lines.length * lineHeight;
  const safeId = escapeXml(id.replace(/[^A-Za-z0-9_-]/g, '-'));
  const body = lines
    .map(
      (line, index) =>
        `<text x="14" y="${52 + index * lineHeight}" font-family="monospace" font-size="12" fill="#334155">${escapeXml(line)}</text>`,
    )
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" id="${safeId}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Mermaid diagram source">
  <rect width="100%" height="100%" fill="#f8fafc" stroke="#cbd5e1"/>
  <text x="14" y="24" font-family="sans-serif" font-size="13" font-weight="600" fill="#0f172a">Mermaid diagram (offline source preview)</text>
  ${body}
</svg>`;
  return { svg };
}

/** Local Mermaid-compatible plugin for Streamdown. */
export const mermaid: DiagramPlugin = {
  name: 'mermaid' as const,
  type: 'diagram' as const,
  language: 'mermaid',

  getMermaid(config?: MermaidConfig): MermaidInstance {
    const mergedConfig = { ...DEFAULT_CONFIG, ...config };
    return {
      initialize(overrides: MermaidConfig) {
        Object.assign(mergedConfig, overrides);
      },
      async render(id: string, source: string): Promise<{ svg: string }> {
        return renderPreview(id, source);
      },
    };
  },
};
