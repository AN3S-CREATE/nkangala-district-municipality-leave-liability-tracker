/**
 * Local automation runtime.
 *
 * Executes the exported Taskade automation definitions entirely on this
 * workstation. Unsupported or invalid actions are logged as structured WARN
 * entries and skipped; one bad action never aborts the rest of a flow.
 *
 * Supported actions:
 * - task.create / updateCustomFields (local data engine)
 * - tasks.find
 * - ai.generate / ai.ask (local LLM, offline responder fallback)
 * - http.sendRequest (bounded egress)
 * - notify.email (local outbox - no mail is actually sent)
 * - BRANCH paths with basic condition evaluation
 */
import automationsJson from '@/data/automations.json';
import {
  createNode,
  getNodes,
  onDataMutation,
  updateNode,
  type DataMutationEvent,
} from '@/lib/genesis-data';
import { completeChatCompletion } from '@/lib/local-llm';
import { respondOffline } from '@/lib/offline-responder';
import { guardedFetch } from '@/lib/local-egress';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface AutomationVariable {
  id?: string;
  type?: string;
  format?: string;
}

interface AutomationDefinition {
  id: string;
  flowTitle: string;
  trigger: {
    type?: string;
    displayName?: string;
    settings?: Record<string, unknown>;
    [key: string]: unknown;
  };
  actions: AutomationAction[];
  variables?: Record<string, AutomationVariable>;
  sourceFile?: string;
}

interface AutomationAction {
  name?: string;
  displayName?: string;
  type?: string;
  valid?: boolean;
  settings?: Record<string, unknown>;
  paths?: AutomationPath[];
  [key: string]: unknown;
}

interface AutomationPath {
  name?: string;
  displayName?: string;
  type?: string;
  settings?: Record<string, unknown>;
  actions?: AutomationAction[];
}

export interface FlowRunResult {
  flowRunId?: string;
  outputs: Record<string, unknown>;
  warnings: string[];
}

export interface OutboxEntry {
  id: string;
  subject: string;
  body: string;
  recipientEmail: string;
  queuedAt: string;
  flowId: string;
}

const AUTOMATIONS: AutomationDefinition[] = (
  automationsJson as unknown as { automations?: AutomationDefinition[] }
).automations ?? [];

const OUTBOX_KEY = 'genesis:outbox';
const MAX_OUTBOX = 50;

let executing = false;

function logFlow(message: string, detail?: unknown): void {
  // eslint-disable-next-line no-console
  console.log(`[RUNTIME:FLOW] ${message}`, detail ?? '');
}

function warnFlow(message: string, detail?: unknown): void {
  // eslint-disable-next-line no-console
  console.warn(`[RUNTIME:FLOW] WARN ${message}`, detail ?? '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Rejects prototype-pollution keys in untrusted flow/form input. */
function assertSafeInput(value: unknown, depth = 0): void {
  if (depth > 12) throw new Error('Flow input is nested too deeply.');
  if (Array.isArray(value)) {
    for (const item of value) assertSafeInput(item, depth + 1);
    return;
  }
  if (!isRecord(value)) return;
  for (const key of Object.keys(value)) {
    if (DANGEROUS_KEYS.has(key)) throw new Error(`Rejected unsafe input key "${key}".`);
    assertSafeInput(value[key], depth + 1);
  }
}

function newFlowRunId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `local-flow-${crypto.randomUUID()}`;
    }
  } catch {
    // fall through
  }
  return `local-flow-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// ---------------------------------------------------------------------------
// Template resolution
// ---------------------------------------------------------------------------

type FlowContext = Record<string, unknown>;

function resolvePath(expression: string, context: FlowContext): unknown {
  const match = expression
    .trim()
    .match(/^([A-Za-z0-9_@-]+)((?:\s*(?:\[\s*["'][^"']+["']\s*\]|\.[A-Za-z0-9_@-]+))*)$/);
  if (match == null) return undefined;
  let current: unknown = context[match[1]];
  const suffix = match[2];
  const tokenRe = /\[\s*["']([^"']+)["']\s*\]|\.([A-Za-z0-9_@-]+)/g;
  let token: RegExpExecArray | null;
  while ((token = tokenRe.exec(suffix)) != null) {
    const key = token[1] ?? token[2];
    if (current == null) return undefined;
    if (Array.isArray(current) && /^\d+$/.test(key)) current = current[Number(key)];
    else if (isRecord(current)) current = current[key];
    else return undefined;
  }
  return current;
}

function interpolate(value: unknown, context: FlowContext): unknown {
  if (typeof value !== 'string') return value;
  return value.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_match, expression: string) => {
    const resolved = resolvePath(expression, context);
    if (resolved == null) return '';
    return typeof resolved === 'string' ? resolved : JSON.stringify(resolved);
  });
}

function interpolateRecord(
  value: Record<string, unknown>,
  context: FlowContext,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    if (raw != null && typeof raw === 'object' && !Array.isArray(raw)) {
      out[key] = interpolateRecord(raw as Record<string, unknown>, context);
    } else {
      out[key] = interpolate(raw, context);
    }
  }
  return out;
}

function projectIdFrom(input: unknown, automation: AutomationDefinition): string {
  if (typeof input === 'string') {
    if (input.includes('{{')) {
      const resolved = interpolate(input, { trigger: {} });
      return typeof resolved === 'string' ? resolved : input;
    }
    return input;
  }
  if (isRecord(input)) {
    const id = input.id;
    if (typeof id === 'string') return id;
  }
  const firstProjectVariable = Object.values(automation.variables ?? {}).find(
    (variable) =>
      variable.format === 'project-id' ||
      variable.format === 'taskade-project-id' ||
      variable.type === 'string',
  );
  return firstProjectVariable?.id ?? '';
}

// ---------------------------------------------------------------------------
// Email outbox (local only)
// ---------------------------------------------------------------------------

function readOutbox(): OutboxEntry[] {
  try {
    if (typeof window === 'undefined' || window.localStorage == null) return [];
    const raw = window.localStorage.getItem(OUTBOX_KEY);
    if (raw == null) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OutboxEntry[]) : [];
  } catch {
    return [];
  }
}

function writeOutbox(entries: OutboxEntry[]): void {
  try {
    if (typeof window === 'undefined' || window.localStorage == null) return;
    window.localStorage.setItem(OUTBOX_KEY, JSON.stringify(entries.slice(0, MAX_OUTBOX)));
  } catch {
    // Outbox is best-effort; never break a flow over it.
  }
}

export function listOutbox(): OutboxEntry[] {
  return readOutbox();
}

export function clearOutbox(): void {
  writeOutbox([]);
}

function queueEmail(entry: Omit<OutboxEntry, 'id' | 'queuedAt'>): OutboxEntry {
  const queued: OutboxEntry = {
    ...entry,
    id: newFlowRunId(),
    queuedAt: new Date().toISOString(),
  };
  writeOutbox([queued, ...readOutbox()]);
  return queued;
}

// ---------------------------------------------------------------------------
// Action execution
// ---------------------------------------------------------------------------

async function offlineAiFallback(prompt: string): Promise<string> {
  const total = prompt.match(/Total Liability:\s*(R?[\d.,]+)/i);
  const employees = prompt.match(/Employees Audited:\s*(\d+)/i);
  const critical = prompt.match(/Critical Debt Count:\s*(\d+)/i);
  if (total != null || employees != null || critical != null) {
    const lines = ['**Offline audit summary (no local model reachable):**'];
    if (total != null) lines.push(`- Total leave liability: ${total[1]}`);
    if (employees != null) lines.push(`- Employees audited: ${employees[1]}`);
    if (critical != null) lines.push(`- Critical balances: ${critical[1]}`);
    lines.push('- Recommendation: enforce mandatory leave for the highest-risk employees.');
    return lines.join('\n');
  }
  return respondOffline(prompt.slice(0, 2000));
}

async function executeAction(
  action: AutomationAction,
  context: FlowContext,
  automation: AutomationDefinition,
  warnings: string[],
): Promise<void> {
  if (action == null || typeof action !== 'object') {
    warnings.push('Skipped a null/invalid action.');
    warnFlow('Skipped a null/invalid action', { flowId: automation.id });
    return;
  }

  const actionKey = typeof action.name === 'string' && action.name !== '' ? action.name : '';
  const label = action.displayName ?? actionKey;

  try {
    if (action.type === 'BRANCH') {
      await executeBranch(action, context, automation, warnings);
      return;
    }

    const settings = isRecord(action.settings) ? action.settings : {};
    const actionName = typeof settings.actionName === 'string' ? settings.actionName : '';
    const input = isRecord(settings.input) ? settings.input : {};

    switch (actionName) {
      case 'task.create': {
        const projectId = projectIdFrom(input.projectId, automation);
        if (projectId === '') throw new Error('task.create has no project id');
        const content = String(interpolate(input.content ?? '', context) ?? '');
        const rawFields = isRecord(input.fields) ? input.fields : {};
        const fields: Record<string, string> = { '/text': content };
        for (const [fieldKey, fieldRaw] of Object.entries(rawFields)) {
          const fieldObj = isRecord(fieldRaw) ? fieldRaw : {};
          const data = isRecord(fieldObj.data) ? fieldObj.data : {};
          const value = interpolate(data.value ?? fieldObj.value ?? '', context);
          fields[fieldKey] = value == null ? '' : String(value);
        }
        const nodeId = await createNode(projectId, fields as Record<string, string>);
        context[actionKey] = { nodeId };
        logFlow(`task.create -> ${projectId}/${nodeId}`);
        break;
      }

      case 'updateCustomFields': {
        const projectId = projectIdFrom(input.projectId, automation);
        const nodeId = String(interpolate(input.nodeId ?? '', context) ?? '');
        if (projectId === '' || nodeId === '') throw new Error('updateCustomFields needs projectId and nodeId');
        const rawFields = isRecord(input.fields) ? input.fields : {};
        const fields: Record<string, string> = {};
        for (const [fieldKey, fieldRaw] of Object.entries(rawFields)) {
          const fieldObj = isRecord(fieldRaw) ? fieldRaw : {};
          const data = isRecord(fieldObj.data) ? fieldObj.data : {};
          const value = interpolate(data.value ?? fieldObj.value ?? '', context);
          fields[fieldKey] = value == null ? '' : String(value);
        }
        await updateNode(projectId, nodeId, fields);
        context[actionKey] = { nodeId };
        logFlow(`updateCustomFields -> ${projectId}/${nodeId}`);
        break;
      }

      case 'tasks.find': {
        const projectId = projectIdFrom(input.projectId, automation);
        if (projectId === '') throw new Error('tasks.find has no project id');
        const rows = await getNodes(projectId);
        context[actionKey] = { tasks: rows };
        logFlow(`tasks.find -> ${rows.length} row(s) from ${projectId}`);
        break;
      }

      case 'ai.generate':
      case 'ai.ask': {
        // The audit action carries the grounded figures in `input` and the
        // instructions in `prompt`; both must reach the model.
        const promptParts = [input.prompt, input.input].filter(
          (part): part is string => typeof part === 'string' && part.trim() !== '',
        );
        const prompt = promptParts
          .map((part) => String(interpolate(part, context) ?? ''))
          .join('\n\n');
        let result: string;
        try {
          result = await completeChatCompletion(
            [
              {
                role: 'system',
                content:
                  'You are a municipal HR assistant. Answer in English. Use ZAR (R) for currency. Only use figures supplied in the prompt; never invent data.',
              },
              { role: 'user', content: prompt },
            ],
            { maxTokens: 900 },
          );
          if (result === '') result = await offlineAiFallback(prompt);
        } catch (err) {
          warnFlow('Local model unavailable - using offline responder', {
            flowId: automation.id,
            action: label,
            reason: err instanceof Error ? err.message : String(err),
          });
          result = await offlineAiFallback(prompt);
        }
        context[actionKey] = { result };
        break;
      }

      case 'http.sendRequest': {
        const url = String(interpolate(input.url ?? '', context) ?? '');
        const method = String(input.method ?? 'GET').toUpperCase();
        if (url === '') throw new Error('http.sendRequest has no url');

        // Cloud URLs were rewritten by the seeder to local://workspace/...
        // Reads resolve against the local data engine instead of a server.
        if (url.startsWith('local://workspace/')) {
          const rest = url.slice('local://workspace/'.length).replace(/^\/+/, '');
          const match = rest.match(/^projects\/([^/?]+)\/nodes(?:\?.*)?$/);
          if (match == null) {
            warnings.push(`Unsupported local workspace resource "${rest}" skipped.`);
            warnFlow('Unsupported local workspace resource', { flowId: automation.id, resource: rest });
            break;
          }
          const projectId = decodeURIComponent(match[1]);
          const nodes = await getNodes(projectId);
          context[actionKey] = { data: { ok: true, payload: { nodes } } };
          logFlow(`local workspace read -> ${nodes.length} row(s) from ${projectId}`);
          break;
        }

        const headers: Record<string, string> = { 'content-type': 'application/json' };
        const rawBody = input.body;
        const body =
          method === 'GET' || method === 'HEAD' || rawBody == null
            ? undefined
            : typeof rawBody === 'string'
              ? String(interpolate(rawBody, context))
              : JSON.stringify(interpolateRecord(isRecord(rawBody) ? rawBody : {}, context));
        const response = await guardedFetch(url, {
          method,
          headers,
          body,
          signal: AbortSignal.timeout(15_000),
        });
        const responseType = String(input.responseType ?? 'json');
        let data: unknown;
        if (responseType === 'json') {
          try {
            data = await response.json();
          } catch {
            data = await response.text();
          }
        } else {
          data = await response.text();
        }
        context[actionKey] = { data, status: response.status, ok: response.ok };
        logFlow(`http.sendRequest ${method} ${new URL(url).host} -> ${response.status}`);
        break;
      }

      case 'notify.email': {
        const subject = String(interpolate(input.subject ?? 'Local automation message', context) ?? '');
        const body = String(interpolate(input.body ?? '', context) ?? '');
        const recipientEmail = String(interpolate(input.recipientEmail ?? '', context) ?? '');
        if (body.trim() === '' || recipientEmail.trim() === '') {
          warnings.push(`notify.email (${label}) skipped: empty body or recipient.`);
          warnFlow('notify.email skipped - empty body or recipient', {
            flowId: automation.id,
            action: label,
          });
          break;
        }
        const queued = queueEmail({
          subject,
          body,
          recipientEmail,
          flowId: automation.id,
        });
        context[actionKey] = { queued: true, outboxId: queued.id };
        logFlow('notify.email queued in the local outbox (no mail sent)', {
          flowId: automation.id,
          outboxId: queued.id,
        });
        break;
      }

      default: {
        warnings.push(`Unsupported action "${actionName || action.type || 'unknown'}" (${label}) skipped.`);
        warnFlow('Unsupported action skipped', {
          flowId: automation.id,
          action: label,
          actionName: actionName || action.type || 'unknown',
        });
      }
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    warnings.push(`Action "${label}" failed: ${reason}`);
    warnFlow('Action failed and was skipped', { flowId: automation.id, action: label, reason });
  }
}

function evaluateRuleset(ruleset: Record<string, unknown>, context: FlowContext): boolean {
  if (ruleset.type === 'FALLBACK') return true;
  const input = isRecord(ruleset.input) ? ruleset.input : null;
  if (input == null) return false;
  const type = String(input.type ?? 'and');
  const values = Array.isArray(input.value) ? input.value : [];
  const results = values.map((entry) => {
    if (!isRecord(entry)) return false;
    if (entry.type === 'and' || entry.type === 'or') return evaluateRuleset({ input: entry }, context);
    const condition = String(entry.condition ?? '');
    const data = interpolate(entry.data ?? '', context);
    const asText = data == null ? '' : typeof data === 'string' ? data : JSON.stringify(data);
    switch (condition) {
      case 'text_is_not_empty':
        return asText.trim() !== '' && asText !== '[]' && asText !== '{}';
      case 'text_is_empty':
        return asText.trim() === '';
      case 'text_contains':
        return asText.includes(String(interpolate(entry.comparator ?? '', context) ?? ''));
      case 'text_equals':
        return asText === String(interpolate(entry.comparator ?? '', context) ?? '');
      default:
        warnFlow('Unsupported branch condition treated as false', { condition });
        return false;
    }
  });
  return type === 'or' ? results.some(Boolean) : results.every(Boolean);
}

async function executeBranch(
  action: AutomationAction,
  context: FlowContext,
  automation: AutomationDefinition,
  warnings: string[],
): Promise<void> {
  const paths = Array.isArray(action.paths) ? action.paths : [];
  const customPaths = paths.filter((branchPath) => {
    const settings = isRecord(branchPath.settings) ? branchPath.settings : {};
    const ruleset = isRecord(settings.ruleset) ? settings.ruleset : {};
    return ruleset.type !== 'FALLBACK';
  });
  const fallbackPath = paths.find((branchPath) => {
    const settings = isRecord(branchPath.settings) ? branchPath.settings : {};
    const ruleset = isRecord(settings.ruleset) ? settings.ruleset : {};
    return ruleset.type === 'FALLBACK';
  });

  let selected: AutomationPath | undefined;
  for (const branchPath of customPaths) {
    const settings = isRecord(branchPath.settings) ? branchPath.settings : {};
    const ruleset = isRecord(settings.ruleset) ? settings.ruleset : {};
    if (evaluateRuleset(ruleset, context)) {
      selected = branchPath;
      break;
    }
  }
  selected = selected ?? fallbackPath;

  if (selected == null) {
    logFlow('BRANCH had no matching path', { flowId: automation.id });
    return;
  }
  for (const child of selected.actions ?? []) {
    await executeAction(child, context, automation, warnings);
  }
}

// ---------------------------------------------------------------------------
// Flow execution
// ---------------------------------------------------------------------------

function findAutomation(flowId: string): AutomationDefinition | undefined {
  return AUTOMATIONS.find((automation) => automation.id === flowId);
}

export function listAutomations(): AutomationDefinition[] {
  return AUTOMATIONS.map((automation) => ({ ...automation }));
}

export function getAutomation(flowId: string): AutomationDefinition | undefined {
  const found = findAutomation(flowId);
  return found == null ? undefined : { ...found };
}

async function executeAutomation(
  automation: AutomationDefinition,
  input: Record<string, unknown>,
): Promise<FlowRunResult> {
  const warnings: string[] = [];
  const flowRunId = newFlowRunId();
  const context: FlowContext = {
    trigger: input,
    triggerTime: new Date().toISOString(),
  };

  if (executing) {
    warnFlow('Skipped re-entrant flow run', { flowId: automation.id });
    return { flowRunId, outputs: context, warnings: ['Skipped re-entrant run.'] };
  }

  executing = true;
  logFlow(`Run started: ${automation.flowTitle}`, { flowId: automation.id, flowRunId });
  try {
    for (const action of automation.actions ?? []) {
      await executeAction(action, context, automation, warnings);
    }
  } finally {
    executing = false;
  }
  logFlow(`Run finished: ${automation.flowTitle}`, {
    flowId: automation.id,
    flowRunId,
    warnings: warnings.length,
  });
  return { flowRunId, outputs: context, warnings };
}

/** Triggers a MANUAL/WEBHOOK-style flow with an optional payload. */
export async function runFlow(
  flowId: string,
  input?: Record<string, unknown>,
): Promise<{ flowRunId?: string }> {
  if (typeof flowId !== 'string' || flowId.trim() === '') {
    throw new Error('Flow ID cannot be empty');
  }
  const automation = findAutomation(flowId);
  if (automation == null) {
    warnFlow('Unknown flow id', { flowId });
    throw new Error(`Automation ${flowId} was not found in src/data/automations.json.`);
  }
  assertSafeInput(input ?? {});
  const result = await executeAutomation(automation, input ?? {});
  return { flowRunId: result.flowRunId };
}

/** Submits values to a FORM-trigger flow. */
export async function submitForm(
  flowId: string,
  values: Record<string, unknown>,
): Promise<{ flowRunId?: string }> {
  if (typeof flowId !== 'string' || flowId.trim() === '') {
    throw new Error('Flow ID cannot be empty');
  }
  const automation = findAutomation(flowId);
  if (automation == null) {
    warnFlow('Unknown form id', { flowId });
    throw new Error(`Form flow ${flowId} was not found in src/data/automations.json.`);
  }
  assertSafeInput(values ?? {});
  const result = await executeAutomation(automation, values ?? {});
  return { flowRunId: result.flowRunId };
}

// ---------------------------------------------------------------------------
// Data-triggered automations
// ---------------------------------------------------------------------------

function triggerMatchesMutation(automation: AutomationDefinition, event: DataMutationEvent): boolean {
  const settings = isRecord(automation.trigger?.settings) ? automation.trigger.settings : {};
  const triggerName = String(settings.triggerName ?? automation.trigger?.type ?? '');
  if (!/task\.custom_attribute_updated|custom_attribute|task\.updated/i.test(triggerName)) return false;
  const input = isRecord(settings.input) ? settings.input : {};
  const projectId = projectIdFrom(input.projectId, automation);
  if (projectId !== '' && event.projectId !== projectId && event.projectId !== '*') return false;
  const fieldId = typeof input.fieldId === 'string' ? input.fieldId : '';
  if (fieldId !== '' && event.fields != null && !(fieldId in event.fields)) return false;
  return event.type === 'updated' || event.type === 'imported' || event.type === 'reset';
}

let unsubscribe: (() => void) | null = null;

/** Wires data mutations to matching local automations. Idempotent. */
export function registerLocalAutomationRuntime(): () => void {
  if (unsubscribe != null) return unsubscribe;
  unsubscribe = onDataMutation((event) => {
    if (executing) return;
    for (const automation of AUTOMATIONS) {
      if (!triggerMatchesMutation(automation, event)) continue;
      void executeAutomation(automation, {
        projectId: event.projectId,
        nodeId: event.nodeId ?? '',
        fields: event.fields ?? {},
        eventType: event.type,
      });
    }
  });
  return unsubscribe;
}
