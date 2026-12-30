import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import seedJson from '@/data/seed.json';

interface SeedShape {
  projects: Record<string, Array<{ id: string; fieldValues: Record<string, string> }>>;
  schemas: Record<
    string,
    Record<string, { type: string; displayName?: string; title?: string }>
  >;
}

const seed = seedJson as unknown as SeedShape;

/** Works whether tests run from the repo root or from apps/default. */
function findRepoRoot(start: string): string {
  let dir = start;
  for (let depth = 0; depth < 8; depth += 1) {
    if (existsSync(path.join(dir, 'manifest.json')) && existsSync(path.join(dir, 'projects'))) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return start;
}

const ROOT = findRepoRoot(process.cwd());

describe('seed contract', () => {
  it('contains every non-build-log project from the raw export', () => {
    const projectDir = path.join(ROOT, 'projects');
    const files = readdirSync(projectDir).filter((file) => file.endsWith('.json'));
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const raw = JSON.parse(readFileSync(path.join(projectDir, file), 'utf8')) as {
        root?: { fields?: Record<string, unknown>; children?: unknown[] };
      };
      const fields = raw.root?.fields ?? {};
      const firstRows = JSON.stringify((raw.root?.children ?? []).slice(0, 2));
      const isBuildLog = Object.keys(fields).length === 0 && /tasks\.md/i.test(firstRows);
      if (isBuildLog) continue;
      const projectId = file.replace(/\.json$/, '');
      expect(seed.projects[projectId], `project ${projectId} missing from seed.json`).toBeDefined();
    }
  });

  it('indexes every attribute under @fieldId, /attributes/@fieldId and its display name', () => {
    for (const [projectId, rows] of Object.entries(seed.projects)) {
      const schemas = seed.schemas[projectId] ?? {};
      const nameOwners = new Map<string, string[]>();
      for (const [fieldId, schema] of Object.entries(schemas)) {
        const name = schema.displayName ?? schema.title;
        if (name == null || name === '') continue;
        nameOwners.set(name, [...(nameOwners.get(name) ?? []), fieldId]);
      }

      for (const row of rows) {
        expect(row.fieldValues.Name, `row ${row.id} has no Name`).toBeDefined();
        expect(row.fieldValues.Title, `row ${row.id} has no Title`).toBeDefined();
        for (const [key, value] of Object.entries(row.fieldValues)) {
          if (!key.startsWith('@')) continue;
          expect(row.fieldValues[`/attributes/${key}`], `${projectId}/${row.id} ${key}`).toBe(value);
        }
        for (const [fieldId, schema] of Object.entries(schemas)) {
          const value = row.fieldValues[fieldId];
          if (value == null) continue;
          expect(row.fieldValues[`/attributes/${fieldId}`]).toBe(value);
          const name = schema.displayName ?? schema.title;
          if (name != null && (nameOwners.get(name)?.length ?? 0) === 1) {
            expect(row.fieldValues[name]).toBe(value);
          }
        }
      }
    }
  });
});
