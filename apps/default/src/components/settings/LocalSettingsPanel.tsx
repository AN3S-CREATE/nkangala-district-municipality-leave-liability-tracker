import * as React from 'react';
import { toast } from 'sonner';
import { Download, PlugZap, Settings2, ShieldCheck, Trash2, Upload } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  exportWorkspace,
  getStorageStats,
  importWorkspace,
  resetToSeed,
  type StorageStats,
} from '@/lib/genesis-data';
import { getLocalSettings, saveLocalSettings, type LocalSettings } from '@/lib/local-settings';
import { pingLocalLlm } from '@/lib/local-llm';
import { deleteSecret, listSecretAliases, normalizeSecretAlias, setSecret } from '@/lib/local-secrets';
import { clearOutbox, listAutomations, listOutbox, runFlow } from '@/lib/local-automations';

export interface LocalSettingsPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="text-sm font-semibold text-foreground">{children}</h3>;
}

function downloadJson(filename: string, value: unknown): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Local Standalone Control Panel.
 *
 * Everything here is local: LLM endpoint, egress policy, workspace
 * export/import/reset, operator profiles, the local secret vault and manual
 * automation triggers.
 */
export function LocalSettingsPanel({ open, onOpenChange }: LocalSettingsPanelProps) {
  const [settings, setSettings] = React.useState<LocalSettings>(() => getLocalSettings());
  const [stats, setStats] = React.useState<StorageStats | null>(null);
  const [testing, setTesting] = React.useState(false);
  const [testResult, setTestResult] = React.useState<string | null>(null);
  const [resetArmed, setResetArmed] = React.useState(false);
  const [importText, setImportText] = React.useState<string | null>(null);
  const [importName, setImportName] = React.useState('');
  const [secretAlias, setSecretAlias] = React.useState('');
  const [secretValue, setSecretValue] = React.useState('');
  const [secretAliases, setSecretAliases] = React.useState<string[]>(() => listSecretAliases());
  const [runningFlowId, setRunningFlowId] = React.useState<string | null>(null);
  const [outboxCount, setOutboxCount] = React.useState(() => listOutbox().length);

  const automations = React.useMemo(() => listAutomations(), []);

  React.useEffect(() => {
    if (!open) {
      setResetArmed(false);
      setImportText(null);
      setImportName('');
      return;
    }
    setSettings(getLocalSettings());
    void getStorageStats().then(setStats).catch(() => setStats(null));
    setSecretAliases(listSecretAliases());
    setOutboxCount(listOutbox().length);
  }, [open]);

  const update = (patch: Partial<LocalSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleSave = () => {
    const saved = saveLocalSettings(settings);
    setSettings(saved);
    toast.success('Local settings saved');
  };

  const handleTest = async () => {
    if (!settings.llmEnabled) {
      setTestResult('Local AI is disabled. Enable it to test a model endpoint.');
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const result = await pingLocalLlm(settings.llmBaseUrl);
      setTestResult(result.ok ? `Connected: ${result.detail}` : `Not reachable: ${result.detail}`);
    } finally {
      setTesting(false);
    }
  };

  const handleExport = async () => {
    try {
      const data = await exportWorkspace();
      downloadJson(`nkangala-workspace-${new Date().toISOString().slice(0, 10)}.json`, data);
      toast.success('Workspace exported');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Export failed');
    }
  };

  const handleImportFile = async (file: File | undefined) => {
    if (file == null) return;
    try {
      const text = await file.text();
      setImportText(text);
      setImportName(file.name);
    } catch {
      toast.error('Could not read the selected file');
    }
  };

  const handleImportConfirm = async () => {
    if (importText == null) return;
    try {
      await importWorkspace(importText);
      toast.success('Workspace imported - reloading');
      setTimeout(() => window.location.reload(), 600);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Import failed');
    }
  };

  const handleReset = async () => {
    if (!resetArmed) {
      setResetArmed(true);
      return;
    }
    try {
      await resetToSeed();
      toast.success('Reset to factory seed data - reloading');
      setTimeout(() => window.location.reload(), 600);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Reset failed');
      setResetArmed(false);
    }
  };

  const handleRunFlow = async (flowId: string, title: string) => {
    setRunningFlowId(flowId);
    try {
      await runFlow(flowId, {});
      toast.success(`Flow "${title}" finished locally`);
      setOutboxCount(listOutbox().length);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Flow "${title}" failed`);
    } finally {
      setRunningFlowId(null);
    }
  };

  const handleSaveSecret = () => {
    const alias = normalizeSecretAlias(secretAlias);
    if (alias === '' || secretValue === '') {
      toast.error('Enter an alias and a value');
      return;
    }
    setSecret(alias, secretValue);
    setSecretValue('');
    setSecretAlias('');
    setSecretAliases(listSecretAliases());
    toast.success(`Secret "${alias}" stored locally`);
  };

  const activeProfile =
    settings.profiles.find((profile) => profile.id === settings.activeProfileId) ?? settings.profiles[0];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle className="flex items-center gap-2">
            <Settings2 className="size-5" />
            Local Settings
          </SheetTitle>
          <SheetDescription>
            Standalone control panel - everything stays on this workstation.
          </SheetDescription>
        </SheetHeader>

        <Tabs defaultValue="ai" className="flex min-h-0 flex-1 flex-col">
          <TabsList className="mx-5 mt-4 grid grid-cols-4">
            <TabsTrigger value="ai">Local AI</TabsTrigger>
            <TabsTrigger value="data">Data</TabsTrigger>
            <TabsTrigger value="flows">Flows</TabsTrigger>
            <TabsTrigger value="access">Access</TabsTrigger>
          </TabsList>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-4">
            {/* ---------------------------------------------------------- */}
            <TabsContent value="ai" className="mt-0 space-y-5">
              <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
                <div className="space-y-1">
                  <Label htmlFor="llm-enabled">Enable local AI model</Label>
                  <p className="text-xs text-muted-foreground">
                    When off, chat answers from local workspace data only (no network calls).
                  </p>
                </div>
                <Switch
                  id="llm-enabled"
                  checked={settings.llmEnabled}
                  onCheckedChange={(checked) => update({ llmEnabled: checked })}
                />
              </div>

              <div className="space-y-2">
                <SectionTitle>Local model endpoint</SectionTitle>
                <Label htmlFor="llm-url">Base URL (OpenAI-compatible)</Label>
                <Input
                  id="llm-url"
                  value={settings.llmBaseUrl}
                  onChange={(event) => update({ llmBaseUrl: event.target.value })}
                  placeholder="http://localhost:11434/v1"
                  spellCheck={false}
                  disabled={!settings.llmEnabled}
                />
                <p className="text-xs text-muted-foreground">
                  Ollama: http://localhost:11434/v1 · LM Studio: http://localhost:1234/v1
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="llm-model">Model ID</Label>
                <Input
                  id="llm-model"
                  value={settings.llmModel}
                  onChange={(event) => update({ llmModel: event.target.value })}
                  placeholder="llama3.2"
                  spellCheck={false}
                  disabled={!settings.llmEnabled}
                />
              </div>

              <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
                <div className="space-y-1">
                  <Label htmlFor="egress">Allow external network access</Label>
                  <p className="text-xs text-muted-foreground">
                    Off by default. When off, only localhost / 127.0.0.1 / ::1 requests are permitted.
                  </p>
                </div>
                <Switch
                  id="egress"
                  checked={settings.allowExternalEgress}
                  onCheckedChange={(checked) => update({ allowExternalEgress: checked })}
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <Button onClick={handleSave}>Save settings</Button>
                <Button variant="outline" onClick={() => void handleTest()} disabled={testing || !settings.llmEnabled}>
                  <PlugZap className="size-4" />
                  {testing ? 'Testing…' : 'Test connection'}
                </Button>
              </div>
              {testResult != null ? (
                <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">{testResult}</p>
              ) : null}
            </TabsContent>

            {/* ---------------------------------------------------------- */}
            <TabsContent value="data" className="mt-0 space-y-5">
              <div className="space-y-1">
                <SectionTitle>Local data store</SectionTitle>
                {stats != null ? (
                  <p className="text-xs text-muted-foreground">
                    {stats.projects} project(s) · {stats.rows} row(s) · {(stats.serializedBytes / 1024).toFixed(1)} KB ·
                    storage: {stats.storageMode}
                    {stats.localStorageMirrored ? ' (localStorage mirror active)' : ' (IndexedDB only)'}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">Reading storage stats…</p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => void handleExport()}>
                  <Download className="size-4" />
                  Export workspace JSON
                </Button>
                <input
                  id="workspace-import-input"
                  type="file"
                  accept="application/json,.json"
                  className="sr-only"
                  onChange={(event) => void handleImportFile(event.target.files?.[0])}
                />
                <Button
                  variant="outline"
                  onClick={() => document.getElementById('workspace-import-input')?.click()}
                >
                  <Upload className="size-4" />
                  Choose import JSON
                </Button>
              </div>

              {importText != null ? (
                <div className="space-y-2 rounded-lg border border-warning/40 bg-warning/5 p-3">
                  <p className="text-sm">
                    Import <span className="font-semibold">{importName}</span>? This replaces the local workspace
                    database.
                  </p>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => void handleImportConfirm()}>
                      Confirm import
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setImportText(null);
                        setImportName('');
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : null}

              <div className="space-y-2 rounded-lg border border-destructive/40 p-3">
                <SectionTitle>Reset to factory seed data</SectionTitle>
                <p className="text-xs text-muted-foreground">
                  Deletes all local changes and rehydrates from src/data/seed.json. This cannot be undone -
                  export first.
                </p>
                <Button variant="destructive" onClick={() => void handleReset()}>
                  <Trash2 className="size-4" />
                  {resetArmed ? 'Click again to confirm reset' : 'Reset workspace…'}
                </Button>
                {resetArmed ? (
                  <Button size="sm" variant="outline" onClick={() => setResetArmed(false)}>
                    Cancel
                  </Button>
                ) : null}
              </div>

              <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
                <p className="mb-1 flex items-center gap-1.5 font-semibold text-foreground">
                  <ShieldCheck className="size-3.5" />
                  POPIA notice
                </p>
                <p>
                  This workspace may contain personal information of municipal employees. Keep it on this
                  workstation, apply data minimisation (export only what you need), restrict access, and delete
                  local copies/exports when the retention purpose ends. The Information Officer owns the
                  municipality&apos;s official PAIA/POPIA manual and privacy policy.
                </p>
              </div>
            </TabsContent>

            {/* ---------------------------------------------------------- */}
            <TabsContent value="flows" className="mt-0 space-y-4">
              <div>
                <SectionTitle>Manual flow triggers</SectionTitle>
                <p className="mt-1 text-xs text-muted-foreground">
                  Scheduled triggers do not run in the background offline; run any flow here on demand.
                </p>
              </div>

              <ul className="space-y-2">
                {automations.map((automation) => (
                  <li
                    key={automation.id}
                    className="flex items-center justify-between gap-3 rounded-lg border p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{automation.flowTitle}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {automation.trigger?.displayName ?? automation.trigger?.type ?? 'MANUAL'} ·{' '}
                        {automation.actions?.length ?? 0} action(s)
                      </p>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => void handleRunFlow(automation.id, automation.flowTitle)}
                      disabled={runningFlowId != null}
                    >
                      {runningFlowId === automation.id ? 'Running…' : 'Run'}
                    </Button>
                  </li>
                ))}
                {automations.length === 0 ? (
                  <li className="text-sm text-muted-foreground">No automations were exported.</li>
                ) : null}
              </ul>

              <div className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <p className="text-sm font-medium">Local email outbox</p>
                  <p className="text-xs text-muted-foreground">
                    {outboxCount} queued message(s). Nothing is sent from this device.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={outboxCount === 0}
                  onClick={() => {
                    clearOutbox();
                    setOutboxCount(0);
                    toast.success('Outbox cleared');
                  }}
                >
                  Clear
                </Button>
              </div>
            </TabsContent>

            {/* ---------------------------------------------------------- */}
            <TabsContent value="access" className="mt-0 space-y-5">
              <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
                <div className="space-y-1">
                  <Label htmlFor="multi-profile">Enable multi-profile switching</Label>
                  <p className="text-xs text-muted-foreground">
                    Off: single-tenant local operator access. On: choose a profile at sign-in.
                  </p>
                </div>
                <Switch
                  id="multi-profile"
                  checked={settings.multiProfile}
                  onCheckedChange={(checked) => update({ multiProfile: checked })}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="active-profile">Active operator profile</Label>
                <select
                  id="active-profile"
                  value={activeProfile?.id ?? ''}
                  onChange={(event) => update({ activeProfileId: event.target.value })}
                  className="border-input bg-background w-full rounded-md border px-2 py-1.5 text-sm"
                >
                  {settings.profiles.map((profile) => (
                    <option key={profile.id} value={profile.id}>
                      {profile.name} ({profile.role})
                    </option>
                  ))}
                </select>
                <Button size="sm" onClick={handleSave}>
                  Save access settings
                </Button>
              </div>

              <div className="space-y-2 rounded-lg border p-3">
                <SectionTitle>Local secret vault</SectionTitle>
                <p className="text-xs text-muted-foreground">
                  Used by the proxy shim for <code>{'{{secret}}'}</code> placeholders. Values are never shown or
                  logged.
                </p>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="secret-alias">Alias</Label>
                    <Input
                      id="secret-alias"
                      value={secretAlias}
                      onChange={(event) => setSecretAlias(event.target.value)}
                      placeholder="openai"
                      className="w-40"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="secret-value">Value</Label>
                    <Input
                      id="secret-value"
                      type="password"
                      autoComplete="off"
                      value={secretValue}
                      onChange={(event) => setSecretValue(event.target.value)}
                      className="w-48"
                    />
                  </div>
                  <Button size="sm" onClick={handleSaveSecret}>
                    Save secret
                  </Button>
                </div>
                {secretAliases.length > 0 ? (
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {secretAliases.map((alias) => (
                      <li
                        key={alias}
                        className="flex items-center gap-1 rounded-full border px-2 py-1 text-xs"
                      >
                        {alias}
                        <button
                          aria-label={`Delete secret ${alias}`}
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() => {
                            deleteSecret(alias);
                            setSecretAliases(listSecretAliases());
                          }}
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-muted-foreground">No secrets stored.</p>
                )}
              </div>
            </TabsContent>
          </div>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
