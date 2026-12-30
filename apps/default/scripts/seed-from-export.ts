#!/usr/bin/env tsx
/**
 * seed-from-export.ts
 *
 * Idempotent migration of a Taskade Genesis workspace export into local,
 * offline data bundles for this Vite + React app.
 *
 * Usage (from apps/<appId>):
 *   npm run seed          # write bundles + localize media
 *   npm run seed:dry      # discovery only, writes nothing
 *
 * Inputs (repository root): manifest.json, projects/*.json, agents/*.json,
 * automations/*.json, media/<uuid>/metadata.json + binary siblings.
 *
 * Outputs (apps/<appId>):
 *   src/data/{seed,agents,automations,media-map,migration-manifest}.json
 *   public/media/<filename>
 *
 * Guarantees:
 * - Missing/empty input directories produce valid empty structures, never ENOENT.
 * - Malformed JSON is quarantined in migration-manifest.json and never aborts the run.
 * - Re-running produces byte-identical output except `generatedAt`.
 * - /media/ rewrites are idempotent (already-local paths are left untouched).
 * - No secrets are ever read, resolved, or written.
 */
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface FieldSchema {
  type: string;
  displayName?: string;
  title?: string;
  options?: Record<string, { id: string; name: string; color?: string }>;
}

interface SeedRow {
  id: string;
  parentId: null;
  content: string;
  fieldValues: Record<string, string>;
}

interface SeedBundle {
  spaceId: string;
  generatedAt: string;
  schemas: Record<string, Record<string, FieldSchema>>;
  projects: Record<string, SeedRow[]>;
}

interface AgentBundleEntry {
  id: string;
  name: string;
  description: string;
  introduction: string;
  conversationStarters: Array<{ id: string; text: string; prompt: string }>;
  commands: unknown[];
  variables: Record<string, unknown>;
  knowledgeProjectIds: string[];
  toolbox: unknown[];
  sourceFile: string;
}

interface AutomationBundleEntry {
  id: string;
  flowTitle: string;
  trigger: Record<string, unknown>;
  actions: unknown[];
  variables: Record<string, unknown>;
  sourceFile: string;
}

interface MediaAsset {
  id: string;
  url: string;
  filename: string;
  sourceUuid: string;
  s3KeyOriginal: string | null;
  kind: string;
  name: string;
  mimeType: string | null;
  size: number | null;
  sha256: string;
}

interface MediaMap {
  generatedAt: string;
  assets: Record<string, MediaAsset>;
}

interface Decision {
  stage: 'S1' | 'S2' | 'S3' | 'S4';
  code: string;
  message: string;
  detail?: Record<string, unknown>;
}

interface MigrationManifest {
  spaceId: string;
  spaceName: string;
  generatedAt: string;
  source: { exportVersion: string | null; exportedAt: string | null; apps: string[] };
  counts: {
    projectsDiscovered: number;
    projectsMigrated: number;
    buildLogsSkipped: number;
    rows: number;
    agents: number;
    flows: number;
    mediaFiles: number;
    mediaDeduplicated: number;
  };
  decisions: Decision[];
  fieldCollisions: Array<{
    projectId: string;
    displayName: string;
    winnerFieldId: string;
    loserFieldIds: string[];
    rule: string;
  }>;
  quarantined: Array<{ file: string; reason: string }>;
  warnings: string[];
}

// ---------------------------------------------------------------------------
// Paths & constants
// ---------------------------------------------------------------------------

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');
const REPO_ROOT = path.resolve(APP_DIR, '..', '..');
const DATA_DIR = path.join(APP_DIR, 'src', 'data');
const PUBLIC_MEDIA_DIR = path.join(APP_DIR, 'public', 'media');
const DRY_RUN = process.argv.includes('--dry-run');

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MEDIA_URL_PREFIX = 'https://files.taskade.com';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function log(stage: 'S1' | 'S2' | 'S3' | 'S4', message: string, detail?: unknown): void {
  const suffix = detail === undefined ? '' : ` ${JSON.stringify(detail)}`;
  // eslint-disable-next-line no-console
  console.log(`[MIGRATE:${stage}] ${message}${suffix}`);
}

function warn(stage: 'S1' | 'S2' | 'S3' | 'S4', message: string, detail?: unknown): void {
  const suffix = detail === undefined ? '' : ` ${JSON.stringify(detail)}`;
  // eslint-disable-next-line no-console
  console.warn(`[MIGRATE:${stage}] WARN ${message}${suffix}`);
}

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8')) as unknown;
}

function listJsonDir(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json') && statSync(path.join(dir, f)).isFile())
    .sort();
}

function stripControlChars(value: string): string {
  // Keep \n and \t; drop other C0/C1 controls.
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
}

function contentFromText(text: unknown): string {
  const ops =
    text != null && typeof text === 'object' && Array.isArray((text as { ops?: unknown[] }).ops)
      ? ((text as { ops: Array<{ insert?: unknown }> }).ops ?? [])
      : [];
  const joined = ops
    .map((op) => (typeof op.insert === 'string' ? op.insert : ''))
    .join('');
  return stripControlChars(joined).replace(/\n+$/, '');
}

function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > 0 ? cleaned : 'asset';
}

function sha256File(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function asRecord(value: unknown): Record<string, unknown> {
  return value != null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Normalizes a Taskade attribute value to the string stored in fieldValues. */
function attributeToString(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return stripControlChars(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (obj.optionId != null) return String(obj.optionId);
    if (obj.dateTime != null) return String(obj.dateTime);
    if (obj.date != null) return String(obj.date);
    if (obj.value != null) return attributeToString(obj.value);
    try {
      return JSON.stringify(obj);
    } catch {
      return '';
    }
  }
  return String(value);
}

function stableJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/**
 * Removes cloud endpoints from exported definitions so runtime code (and the
 * generated data bundles) never reference a Taskade server.
 * `https://<x>.taskade.app/api/taskade/<path>` becomes `local://workspace/<path>`.
 */
function rewriteCloudUrls(value: unknown): unknown {
  if (typeof value === 'string') {
    return value
      .replace(/https:\/\/(?:[a-z0-9-]+\.)*taskade\.app\/api\/taskade\//gi, 'local://workspace/')
      .replace(/https:\/\/(?:[a-z0-9-]+\.)*taskade\.app\//gi, 'local://workspace/')
      .replace(/https:\/\/files\.taskade\.com\//gi, 'local://media/');
  }
  if (Array.isArray(value)) return value.map(rewriteCloudUrls);
  if (value != null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(key)) continue;
      out[key] = rewriteCloudUrls(item);
    }
    return out;
  }
  return value;
}

function writeJsonIfChanged(file: string, value: unknown): boolean {
  const next = stableJson(value);
  if (existsSync(file) && readFileSync(file, 'utf8') === next) return false;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, next, 'utf8');
  return true;
}

// ---------------------------------------------------------------------------
// Project parsing
// ---------------------------------------------------------------------------

interface ParsedProject {
  projectId: string;
  fields: Record<string, FieldSchema>;
  rows: SeedRow[];
  rowCount: number;
  isBuildLog: boolean;
  collisions: MigrationManifest['fieldCollisions'];
}

function normalizeFieldSchema(raw: unknown): FieldSchema | null {
  const obj = asRecord(raw);
  const type = typeof obj.type === 'string' ? obj.type : 'string';
  const field: FieldSchema = { type };
  if (typeof obj.displayName === 'string' && obj.displayName.trim() !== '') {
    field.displayName = obj.displayName;
  }
  if (typeof obj.title === 'string' && obj.title.trim() !== '') {
    field.title = obj.title;
  }
  const options = asRecord(obj.options);
  if (Object.keys(options).length > 0) {
    const normalized: Record<string, { id: string; name: string; color?: string }> = {};
    for (const [key, optionRaw] of Object.entries(options)) {
      const option = asRecord(optionRaw);
      const id = typeof option.id === 'string' ? option.id : key;
      const name = typeof option.name === 'string' ? option.name : id;
      normalized[key] = { id, name };
      if (typeof option.color === 'string') normalized[key].color = option.color;
    }
    field.options = normalized;
  }
  return field;
}

/** Lower rank wins a display-name collision; ties break on fieldId. */
function resolveCollisionWinners(
  projectId: string,
  fields: Record<string, FieldSchema>,
  rawFields: Record<string, unknown>,
): {
  winners: Map<string, string>;
  collisions: MigrationManifest['fieldCollisions'];
} {
  const byName = new Map<string, Array<{ id: string; rank: number }>>();
  Object.entries(fields).forEach(([fieldId], index) => {
    const name = fields[fieldId].displayName ?? fields[fieldId].title;
    if (name == null || name === '') return;
    const raw = asRecord(rawFields[fieldId]);
    const rawRank = raw.rank ?? raw.order;
    const rank =
      typeof rawRank === 'number'
        ? rawRank
        : typeof rawRank === 'string' && rawRank.trim() !== '' && Number.isFinite(Number(rawRank))
          ? Number(rawRank)
          : index;
    const list = byName.get(name) ?? [];
    list.push({ id: fieldId, rank });
    byName.set(name, list);
  });

  const winners = new Map<string, string>();
  const collisions: MigrationManifest['fieldCollisions'] = [];
  for (const [displayName, list] of byName) {
    const sorted = [...list].sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id));
    winners.set(displayName, sorted[0].id);
    if (sorted.length > 1) {
      collisions.push({
        projectId,
        displayName,
        winnerFieldId: sorted[0].id,
        loserFieldIds: sorted.slice(1).map((c) => c.id),
        rule: 'lower rank wins; ties broken by fieldId',
      });
    }
  }
  return { winners, collisions };
}

function parseProject(projectId: string, raw: unknown): ParsedProject {
  const root = asRecord(asRecord(raw).root);
  const rawFields = asRecord(root.fields);
  const fields: Record<string, FieldSchema> = {};
  for (const [fieldId, fieldRaw] of Object.entries(rawFields)) {
    const normalized = normalizeFieldSchema(fieldRaw);
    if (normalized != null) fields[fieldId] = normalized;
  }

  const { winners, collisions } = resolveCollisionWinners(projectId, fields, rawFields);

  // A build log is a project with no database fields whose content is TASKS.md.
  const isBuildLog =
    Object.keys(fields).length === 0 && projectContainsTasksMarker(root);

  const rows: SeedRow[] = [];
  let index = 0;

  const walk = (nodes: unknown): void => {
    if (!Array.isArray(nodes)) return;
    for (const nodeRaw of nodes) {
      const node = asRecord(nodeRaw);
      const content = contentFromText(node.text);
      const id =
        typeof node.id === 'string' && node.id !== ''
          ? node.id
          : `row-${projectId}-${index}-${createHash('sha1').update(content).digest('hex').slice(0, 8)}`;
      const fieldValues: Record<string, string> = { Name: '', Title: '' };

      const attributes = asRecord(node.attributes);
      for (const [attrKey, attrValue] of Object.entries(attributes)) {
        if (DANGEROUS_KEYS.has(attrKey)) continue;
        const value = attributeToString(attrValue);
        const pathKey = `/attributes/${attrKey}`;
        fieldValues[attrKey] = value;
        fieldValues[pathKey] = value;
        const schema = fields[attrKey];
        const displayName = schema?.displayName ?? schema?.title;
        if (displayName != null && displayName !== '' && winners.get(displayName) === attrKey) {
          fieldValues[displayName] = value;
        }
      }

      fieldValues.Name = fieldValues.Name || content;
      fieldValues.Title = fieldValues.Title || content;

      rows.push({ id, parentId: null, content, fieldValues });
      index += 1;
      walk(node.children);
    }
  };
  walk(root.children);

  return { projectId, fields, rows, rowCount: rows.length, isBuildLog, collisions };
}

function projectContainsTasksMarker(root: Record<string, unknown>): boolean {
  const rootText = contentFromText(root.text);
  if (/tasks\.md/i.test(rootText)) return true;
  let found = false;
  const walk = (nodes: unknown, depth: number): void => {
    if (found || depth > 2 || !Array.isArray(nodes)) return;
    for (const nodeRaw of nodes) {
      const node = asRecord(nodeRaw);
      if (/tasks\.md/i.test(contentFromText(node.text))) {
        found = true;
        return;
      }
      walk(node.children, depth + 1);
    }
  };
  walk(root.children, 0);
  return found;
}

// ---------------------------------------------------------------------------
// Media localization
// ---------------------------------------------------------------------------

interface MediaLocalization {
  mediaMap: MediaMap;
  filesCopied: number;
  deduplicated: number;
  decisions: Decision[];
  warnings: string[];
}

function localizeMedia(appDir: string, mediaDir: string, generatedAt: string): MediaLocalization {
  const assets: Record<string, MediaAsset> = {};
  const decisions: Decision[] = [];
  const warnings: string[] = [];
  let filesCopied = 0;
  let deduplicated = 0;

  const byFilename = new Map<string, { sha: string; filename: string }>();
  const targetDir = path.join(appDir, 'public', 'media');

  if (!existsSync(mediaDir)) {
    return {
      mediaMap: { generatedAt, assets },
      filesCopied,
      deduplicated,
      decisions,
      warnings,
    };
  }

  const uuids = readdirSync(mediaDir)
    .filter((entry) => statSync(path.join(mediaDir, entry)).isDirectory())
    .sort();

  for (const uuid of uuids) {
    const dir = path.join(mediaDir, uuid);
    const metadataFile = path.join(dir, 'metadata.json');
    if (!existsSync(metadataFile)) {
      warnings.push(`media/${uuid}: metadata.json missing, folder skipped`);
      continue;
    }

    let metadata: Record<string, unknown>;
    try {
      metadata = asRecord(readJson(metadataFile));
    } catch (err) {
      warnings.push(`media/${uuid}: malformed metadata.json (${(err as Error).message})`);
      continue;
    }

    const fileDesc = asRecord(metadata.fileDesc);
    const id = typeof fileDesc.id === 'string' && fileDesc.id !== '' ? fileDesc.id : `space-files/${uuid}`;
    const s3KeyOriginal = typeof fileDesc.s3KeyOriginal === 'string' ? fileDesc.s3KeyOriginal : null;
    const kind = typeof metadata.kind === 'string' ? metadata.kind : 'file';
    const name = typeof metadata.name === 'string' && metadata.name !== '' ? metadata.name : `${uuid}`;
    const mimeType = typeof fileDesc.mimetype === 'string' ? fileDesc.mimetype : null;

    const binaries = readdirSync(dir)
      .filter((f) => f !== 'metadata.json' && statSync(path.join(dir, f)).isFile())
      .sort();

    if (binaries.length === 0) {
      warnings.push(`media/${uuid}: no binary sibling found, asset ${id} skipped`);
      continue;
    }

    // Prefer the binary that matches metadata.name; otherwise the first one.
    const binary =
      binaries.find((f) => f === name) ??
      binaries.find((f) => sanitizeFilename(f) === sanitizeFilename(name)) ??
      binaries[0];
    const source = path.join(dir, binary);
    const sha = sha256File(source);
    let filename = sanitizeFilename(name);

    const existing = byFilename.get(filename);
    if (existing != null) {
      if (existing.sha === sha) {
        deduplicated += 1;
        filename = existing.filename;
        decisions.push({
          stage: 'S2',
          code: 'media-deduplicated',
          message: `media/${uuid}: identical content already localized as ${filename}`,
          detail: { uuid, id },
        });
      } else {
        const prefixed = `${uuid.slice(0, 8)}-${filename}`;
        decisions.push({
          stage: 'S2',
          code: 'media-name-collision',
          message: `media/${uuid}: filename "${filename}" already used by different content; stored as "${prefixed}"`,
          detail: { uuid, id },
        });
        filename = prefixed;
      }
    }

    if (!byFilename.has(filename)) {
      byFilename.set(filename, { sha, filename });
    }

    const url = `/media/${encodeURIComponent(filename)}`;
    const destination = path.join(targetDir, filename);

    if (!DRY_RUN) {
      mkdirSync(targetDir, { recursive: true });
      const alreadyThere =
        existsSync(destination) && sha256File(destination) === sha;
      if (!alreadyThere) {
        copyFileSync(source, destination);
        filesCopied += 1;
      }
    }

    assets[id] = {
      id,
      url,
      filename,
      sourceUuid: uuid,
      s3KeyOriginal,
      kind,
      name,
      mimeType,
      size: statSync(source).size,
      sha256: sha,
    };
  }

  return {
    mediaMap: { generatedAt, assets },
    filesCopied,
    deduplicated,
    decisions,
    warnings,
  };
}

/** Rewrites files.taskade.com references in src/ to /media/ paths. Idempotent. */
function rewriteMediaReferences(
  srcDir: string,
  mediaMap: MediaMap,
  decisions: Decision[],
): number {
  const byUuid = new Map<string, MediaAsset>();
  const byS3Key = new Map<string, MediaAsset>();
  for (const asset of Object.values(mediaMap.assets)) {
    byUuid.set(asset.sourceUuid, asset);
    if (asset.s3KeyOriginal != null) byS3Key.set(asset.s3KeyOriginal, asset);
  }
  if (byUuid.size === 0) return 0;

  let rewrites = 0;
  const visit = (dir: string): void => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) {
        visit(full);
        continue;
      }
      if (!/\.(ts|tsx|js|jsx|css|html|json|md)$/.test(entry)) continue;
      const original = readFileSync(full, 'utf8');
      if (!original.includes(MEDIA_URL_PREFIX)) continue;

      let next = original;
      // https://files.taskade.com/space-files/<uuid>/...
      next = next.replace(
        /https:\/\/files\.taskade\.com\/space-files\/([0-9a-fA-F-]{36})\/[^\s"'`)<>]*/g,
        (match, uuid: string) => {
          const asset = byUuid.get(uuid);
          if (asset == null) {
            decisions.push({
              stage: 'S2',
              code: 'media-reference-unresolved',
              message: `Unresolved media reference ${match}`,
              detail: { uuid },
            });
            return match;
          }
          return asset.url;
        },
      );
      // Any remaining exact s3 key reference.
      for (const [s3Key, asset] of byS3Key) {
        next = next.split(`${MEDIA_URL_PREFIX}/${s3Key}`).join(asset.url);
      }

      if (next !== original) {
        if (!DRY_RUN) writeFileSync(full, next, 'utf8');
        rewrites += 1;
        decisions.push({
          stage: 'S2',
          code: 'media-reference-rewritten',
          message: `Rewrote Taskade CDN references in ${path.relative(APP_DIR, full)}`,
        });
      }
    }
  };
  visit(srcDir);
  return rewrites;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

interface AppRef {
  appId: string;
  dir: string;
}

function discoverApps(repoRoot: string): AppRef[] {
  const appsDir = path.join(repoRoot, 'apps');
  if (!existsSync(appsDir)) return [];
  return readdirSync(appsDir)
    .filter((entry) => statSync(path.join(appsDir, entry)).isDirectory())
    .sort()
    .map((appId) => ({ appId, dir: path.join(appsDir, appId) }));
}

function main(): void {
  const generatedAt = new Date().toISOString();
  const manifestPath = path.join(REPO_ROOT, 'manifest.json');
  const decisions: Decision[] = [];
  const quarantined: MigrationManifest['quarantined'] = [];
  const warnings: string[] = [];

  // ----- S1: discovery -----------------------------------------------------
  let exportManifest: Record<string, unknown> = {};
  if (existsSync(manifestPath)) {
    try {
      exportManifest = asRecord(readJson(manifestPath));
    } catch (err) {
      quarantined.push({ file: 'manifest.json', reason: (err as Error).message });
      warn('S1', 'manifest.json is malformed; continuing with defaults');
    }
  } else {
    warnings.push('manifest.json is missing; spaceId falls back to "local-workspace"');
  }

  const spaceId = typeof exportManifest.spaceId === 'string' ? exportManifest.spaceId : 'local-workspace';
  const spaceMetadata = asRecord(exportManifest.spaceMetadata);
  const spaceName =
    typeof exportManifest.name === 'string'
      ? exportManifest.name
      : typeof spaceMetadata.name === 'string'
        ? spaceMetadata.name
        : 'Local Workspace';

  const apps = discoverApps(REPO_ROOT);
  log('S1', 'Export discovered', {
    spaceId,
    spaceName,
    apps: apps.map((a) => a.appId),
    dryRun: DRY_RUN,
  });

  const projectFiles = listJsonDir(path.join(REPO_ROOT, 'projects'));
  const agentFiles = listJsonDir(path.join(REPO_ROOT, 'agents'));
  const automationFiles = listJsonDir(path.join(REPO_ROOT, 'automations'));
  const mediaDir = path.join(REPO_ROOT, 'media');
  const mediaFolders = existsSync(mediaDir)
    ? readdirSync(mediaDir).filter((e) => statSync(path.join(mediaDir, e)).isDirectory()).length
    : 0;

  log('S1', 'Input inventory', {
    projects: projectFiles.length,
    agents: agentFiles.length,
    automations: automationFiles.length,
    mediaFolders,
  });

  // Source-referenced project ids (per the data-vs-build-log discovery rule).
  const srcProjectIds = new Set<string>();
  const scanSrc = (dir: string): void => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) {
        scanSrc(full);
        continue;
      }
      if (!/\.(ts|tsx)$/.test(entry)) continue;
      if (/\.test\.(ts|tsx)$/.test(entry) || full.includes(`${path.sep}__tests__${path.sep}`)) continue;
      const text = readFileSync(full, 'utf8');
      // Direct project-id arguments to the data helpers.
      for (const match of text.matchAll(
        /(?:getNodes|useProjectNodes|getProjectNodes)\s*\(\s*['"]([A-Za-z0-9_-]{4,64})['"]/g,
      )) {
        srcProjectIds.add(match[1]);
      }
      // Named constants such as LEDGER_PROJECT_ID / AUDIT_LOG_PROJECT_ID.
      for (const match of text.matchAll(
        /const\s+[A-Z0-9_]*PROJECT[A-Z0-9_]*\s*=\s*['"]([A-Za-z0-9_-]{4,64})['"]/g,
      )) {
        srcProjectIds.add(match[1]);
      }
      // The PROJECTS registry object.
      const projectsBlock = text.match(/export\s+const\s+PROJECTS\b[^=]*=\s*\{([\s\S]*?)\n\}/);
      if (projectsBlock != null) {
        for (const match of projectsBlock[1].matchAll(/:\s*['"]([^'"]+)['"]/g)) {
          srcProjectIds.add(match[1]);
        }
      }
    }
  };
  for (const app of apps) scanSrc(path.join(app.dir, 'src'));

  const parsedProjects: ParsedProject[] = [];
  for (const file of projectFiles) {
    const projectId = file.replace(/\.json$/, '');
    try {
      const raw = readJson(path.join(REPO_ROOT, 'projects', file));
      const parsed = parseProject(projectId, raw);
      if (parsed.isBuildLog) {
        decisions.push({
          stage: 'S1',
          code: 'build-log-skipped',
          message: `Skipped build-log project ${projectId} (TASKS.md, no database fields)`,
          detail: { projectId },
        });
        parsedProjects.push(parsed);
        continue;
      }
      if (Object.keys(parsed.fields).length === 0 && !srcProjectIds.has(projectId)) {
        decisions.push({
          stage: 'S1',
          code: 'schemaless-project-retained',
          message: `Project ${projectId} has no fields but is not a TASKS.md build log; retained as free-text rows`,
          detail: { projectId, rows: parsed.rows.length },
        });
      }
      parsedProjects.push(parsed);
    } catch (err) {
      quarantined.push({ file: `projects/${file}`, reason: (err as Error).message });
      warn('S1', `Quarantined malformed project ${file}`, { reason: (err as Error).message });
    }
  }

  const dataProjects = parsedProjects.filter((p) => !p.isBuildLog);
  const buildLogs = parsedProjects.filter((p) => p.isBuildLog);
  log('S1', 'Projects classified', {
    data: dataProjects.length,
    buildLogs: buildLogs.length,
    totalRows: dataProjects.reduce((sum, p) => sum + p.rowCount, 0),
  });

  // Source scans for cloud coupling.
  let cloudRefs = 0;
  for (const app of apps) {
    const srcDir = path.join(app.dir, 'src');
    if (!existsSync(srcDir)) continue;
    const visit = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        const full = path.join(dir, entry);
        if (statSync(full).isDirectory()) {
          visit(full);
          continue;
        }
        if (!/\.(ts|tsx)$/.test(entry)) continue;
        const text = readFileSync(full, 'utf8');
        if (/\/api\/taskade|files\.taskade\.com|@taskade\//.test(text)) cloudRefs += 1;
      }
    };
    visit(srcDir);
  }
  log('S1', 'Cloud-coupling scan', { filesWithReferences: cloudRefs });

  // UI gap audit: unwired handlers / placeholder links / explicit TODOs.
  const stubPatterns: RegExp[] = [
    /onClick=\{\(\)\s*=>\s*\{\s*\}\}/,
    /onClick=\{undefined\}/,
    /href=["']#["']/,
    /\bTODO\b/,
    /\bFIXME\b/,
  ];
  const uiStubs: Array<{ file: string; pattern: string }> = [];
  for (const app of apps) {
    const srcDir = path.join(app.dir, 'src');
    if (!existsSync(srcDir)) continue;
    const visit = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        const full = path.join(dir, entry);
        if (statSync(full).isDirectory()) {
          visit(full);
          continue;
        }
        if (!/\.(ts|tsx)$/.test(entry)) continue;
        const text = readFileSync(full, 'utf8');
        for (const pattern of stubPatterns) {
          if (pattern.test(text)) {
            uiStubs.push({ file: path.relative(REPO_ROOT, full).replace(/\\/g, '/'), pattern: String(pattern) });
          }
        }
      }
    };
    visit(srcDir);
  }
  if (uiStubs.length === 0) {
    decisions.push({
      stage: 'S4',
      code: 'ui-stub-audit-clean',
      message:
        'No simulated upload dropzones, placeholder links or unwired action buttons were found; nothing to wire.',
    });
  } else {
    for (const stub of uiStubs) {
      decisions.push({
        stage: 'S4',
        code: 'ui-stub-detected',
        message: `Potential unwired UI handler in ${stub.file}`,
        detail: { ...stub },
      });
    }
  }

  if (DRY_RUN) {
    log('S1', 'Dry run complete - no files were written');
    return;
  }

  // ----- S2: build/media scaffolding ---------------------------------------
  log('S2', 'Localizing media assets');
  const mediaByApp = new Map<string, MediaLocalization>();
  for (const app of apps) {
    const media = localizeMedia(app.dir, mediaDir, generatedAt);
    mediaByApp.set(app.appId, media);
    for (const decision of media.decisions) decisions.push(decision);
    for (const warning of media.warnings) warnings.push(warning);
    log('S2', `Media localized for ${app.appId}`, {
      assets: Object.keys(media.mediaMap.assets).length,
      copied: media.filesCopied,
      deduplicated: media.deduplicated,
    });
    rewriteMediaReferences(path.join(app.dir, 'src'), media.mediaMap, decisions);
  }

  // ----- S3: seed/agents/automations bundles --------------------------------
  const schemas: SeedBundle['schemas'] = {};
  const projects: SeedBundle['projects'] = {};
  const collisions: MigrationManifest['fieldCollisions'] = [];
  for (const project of [...dataProjects].sort((a, b) => a.projectId.localeCompare(b.projectId))) {
    schemas[project.projectId] = project.fields;
    projects[project.projectId] = project.rows;
    for (const collision of project.collisions) {
      collisions.push(collision);
      decisions.push({
        stage: 'S3',
        code: 'field-display-name-collision',
        message: `Project ${project.projectId}: "${collision.displayName}" is shared by ${[collision.winnerFieldId, ...collision.loserFieldIds].join(', ')}; display-name key assigned to ${collision.winnerFieldId} (lower rank)`,
        detail: { ...collision },
      });
    }
  }

  const seed: SeedBundle = { spaceId, generatedAt, schemas, projects };

  // ASM-01: a project id referenced by the app but absent from the export is
  // initialized as an empty table so the UI never hits an undefined store.
  for (const projectId of [...srcProjectIds].sort()) {
    if (projectId in projects) continue;
    projects[projectId] = [];
    schemas[projectId] = {};
    decisions.push({
      stage: 'S3',
      code: 'missing-project-initialized',
      message: `App references project ${projectId} which is absent from projects/*.json; initialized as an empty table`,
      detail: { projectId },
    });
  }

  const agents: AgentBundleEntry[] = [];
  for (const file of agentFiles) {
    try {
      const raw = asRecord(readJson(path.join(REPO_ROOT, 'agents', file)));
      const id = file.replace(/\.json$/, '');
      const starters = Array.isArray(raw.conversationStarters)
        ? raw.conversationStarters.map((starterRaw, index) => {
            const starter = asRecord(starterRaw);
            const text = typeof starter.text === 'string' ? starter.text : `Starter ${index + 1}`;
            return {
              id: typeof starter.id === 'string' ? starter.id : text,
              text: String(rewriteCloudUrls(text)),
              prompt: String(rewriteCloudUrls(typeof starter.prompt === 'string' ? starter.prompt : text)),
            };
          })
        : [];
      const knowledgeProjectIds = Array.isArray(raw.addToKnowledgeProjectVariables)
        ? raw.addToKnowledgeProjectVariables
            .map((v) => asRecord(v).id)
            .filter((v): v is string => typeof v === 'string' && v !== '')
        : [];
      agents.push({
        id,
        name: typeof raw.name === 'string' ? raw.name : id,
        description: String(rewriteCloudUrls(typeof raw.description === 'string' ? raw.description : '')),
        introduction: String(rewriteCloudUrls(typeof raw.introduction === 'string' ? raw.introduction : '')),
        conversationStarters: starters,
        commands: Array.isArray(raw.commands) ? raw.commands : [],
        variables: asRecord(raw.variables),
        knowledgeProjectIds,
        toolbox: Array.isArray(raw.toolbox) ? raw.toolbox : [],
        sourceFile: `agents/${file}`,
      });
    } catch (err) {
      quarantined.push({ file: `agents/${file}`, reason: (err as Error).message });
      warn('S3', `Quarantined malformed agent ${file}`, { reason: (err as Error).message });
    }
  }
  agents.sort((a, b) => a.id.localeCompare(b.id));

  const automations: AutomationBundleEntry[] = [];
  for (const file of automationFiles) {
    try {
      const raw = asRecord(readJson(path.join(REPO_ROOT, 'automations', file)));
      automations.push({
        id: file.replace(/\.json$/, ''),
        flowTitle: typeof raw.flowTitle === 'string' ? raw.flowTitle : file,
        trigger: rewriteCloudUrls(asRecord(raw.trigger)) as Record<string, unknown>,
        actions: rewriteCloudUrls(Array.isArray(raw.actions) ? raw.actions : []) as unknown[],
        variables: rewriteCloudUrls(asRecord(raw.variables)) as Record<string, unknown>,
        sourceFile: `automations/${file}`,
      });
    } catch (err) {
      quarantined.push({ file: `automations/${file}`, reason: (err as Error).message });
      warn('S3', `Quarantined malformed automation ${file}`, { reason: (err as Error).message });
    }
  }
  automations.sort((a, b) => a.id.localeCompare(b.id));

  // ----- S4: audit manifest ------------------------------------------------
  const totalMedia = [...mediaByApp.values()].reduce(
    (sum, m) => sum + Object.keys(m.mediaMap.assets).length,
    0,
  );
  const totalDedup = [...mediaByApp.values()].reduce((sum, m) => sum + m.deduplicated, 0);

  const migrationManifest: MigrationManifest = {
    spaceId,
    spaceName,
    generatedAt,
    source: {
      exportVersion: typeof exportManifest.version === 'string' ? exportManifest.version : null,
      exportedAt: typeof exportManifest.exportedAt === 'string' ? exportManifest.exportedAt : null,
      apps: apps.map((a) => a.appId),
    },
    counts: {
      projectsDiscovered: projectFiles.length,
      projectsMigrated: dataProjects.length,
      buildLogsSkipped: buildLogs.length,
      rows: dataProjects.reduce((sum, p) => sum + p.rowCount, 0),
      agents: agents.length,
      flows: automations.length,
      mediaFiles: totalMedia,
      mediaDeduplicated: totalDedup,
    },
    decisions,
    fieldCollisions: collisions,
    quarantined,
    warnings,
  };

  log('S3', 'Seed bundle ready', {
    spaceId,
    projects: Object.keys(projects).length,
    rows: migrationManifest.counts.rows,
    agents: agents.length,
    flows: automations.length,
  });

  for (const app of apps) {
    const appDataDir = path.join(app.dir, 'src', 'data');
    writeJsonIfChanged(path.join(appDataDir, 'seed.json'), seed);
    writeJsonIfChanged(path.join(appDataDir, 'agents.json'), { generatedAt, agents });
    writeJsonIfChanged(path.join(appDataDir, 'automations.json'), { generatedAt, automations });
    writeJsonIfChanged(
      path.join(appDataDir, 'media-map.json'),
      mediaByApp.get(app.appId)?.mediaMap ?? { generatedAt, assets: {} },
    );
    writeJsonIfChanged(path.join(appDataDir, 'migration-manifest.json'), migrationManifest);
    log('S4', `Audit bundle written for ${app.appId}`, {
      dataDir: path.relative(REPO_ROOT, appDataDir),
      decisions: decisions.length,
      quarantined: quarantined.length,
    });
  }

  log('S4', 'Migration complete', migrationManifest.counts);
}

main();
