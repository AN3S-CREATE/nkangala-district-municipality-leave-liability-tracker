import * as React from 'react';
import { Toaster } from '@/components/ui/sonner';
import { toast } from 'sonner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { AlertTriangle, Building2, Download, Plus, Upload, X } from 'lucide-react';
import { GenesisAuth, useAuth } from '@/lib/genesis-auth';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { AppHeader, type MainNavId } from '@/components/layout/AppHeader';
import { AuthErrorScreen, AuthLoadingScreen, SignInScreen } from '@/components/auth/AuthScreens';
import { useGlobalErrorLogging } from '@/hooks/use-global-error-logging';

import { useLedgerStore } from '@/store/useLedgerStore';
import { KpiCards } from '@/components/leave/KpiCards';
import { LedgerTable } from '@/components/leave/LedgerTable';
import { RiskBoard } from '@/components/leave/RiskBoard';
import { AuditPanel } from '@/components/leave/AuditPanel';
import { EmployeeFormDialog } from '@/components/leave/EmployeeFormDialog';
import { CsvImportDialog } from '@/components/leave/CsvImportDialog';
import { DeleteEmployeeDialog } from '@/components/leave/DeleteEmployeeDialog';
import { ExportCsvDialog } from '@/components/leave/ExportCsvDialog';
import { PrivacyNoticeDialog } from '@/components/leave/PrivacyNoticeDialog';
import { FloatingAgentChat } from '@/components/blocks/agent-chat/FloatingAgentChat';
import { LocalSettingsPanel } from '@/components/settings/LocalSettingsPanel';
import { DocumentWorkspace } from '@/components/documents/DocumentWorkspace';
import { BRANDING } from '@/config/branding';
import { AGENT_ID } from '@/config/agent';
import { exportEmployeesToCsv, downloadCsv } from '@/lib/csv';
import { logger } from '@/lib/logger';
import { todayInSouthAfrica } from '@/lib/date';
import { userFacingError } from '@/lib/userFacingError';
import type { Employee, EmployeeInput } from '@/lib/leaveLogic';

function ProtectedApp() {
  const auth = useAuth();
  useGlobalErrorLogging();
  const ownerId = auth.user?.profile?.sub;
  const {
    employees,
    summary,
    isLoading,
    error,
    isAuditing,
    lastAuditAt,
    fetchAll,
    clearError,
    createEmployee,
    updateEmployee,
    deleteEmployee,
    bulkImport,
    runAudit,
  } = useLedgerStore();

  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Employee | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [csvOpen, setCsvOpen] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<Employee | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);
  const [privacyOpen, setPrivacyOpen] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [activeMainNav, setActiveMainNav] = React.useState<MainNavId>('leave');

  React.useEffect(() => {
    document.title = BRANDING.pageTitle;
  }, []);

  React.useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  React.useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  const handleAdd = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const handleEdit = (e: Employee) => {
    setEditing(e);
    setFormOpen(true);
  };

  const handleSubmit = async (input: EmployeeInput) => {
    if (!ownerId) {
      toast.error('Your session is missing a user identifier. Please sign in again.');
      throw new Error('Missing owner identifier');
    }
    setIsSubmitting(true);
    try {
      if (editing) {
        await updateEmployee(editing.id, input, ownerId);
        toast.success('Employee updated');
      } else {
        await createEmployee(input, ownerId);
        toast.success('Employee added');
      }
    } catch (err) {
      logger.error('Employee save failed', { error: err });
      toast.error(userFacingError(err, 'Failed to save employee'));
      throw err;
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteEmployee(deleteTarget.id);
      toast.success('Employee removed');
    } catch (err) {
      logger.error('Employee delete failed', { error: err });
      toast.error(userFacingError(err, 'Failed to delete employee'));
    } finally {
      setIsDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleImport = async (rows: EmployeeInput[]) => {
    if (!ownerId) {
      return {
        succeeded: 0,
        failed: rows.length,
        errors: ['Your session is missing a user identifier. Please sign in again.'],
      };
    }
    const result = await bulkImport(rows, ownerId);
    if (result.rejected) {
      toast.info('Import already in progress — hang tight, one run at a time.');
      return result;
    }
    if (result.succeeded > 0) toast.success(`Imported ${result.succeeded} employee(s)`);
    if (result.failed > 0) toast.error(`${result.failed} row(s) failed to import`);
    return result;
  };

  const handleExportConfirmed = () => {
    const csv = exportEmployeesToCsv(employees);
    downloadCsv(`nkangala-leave-liability-${todayInSouthAfrica()}.csv`, csv);
    logger.info('Ledger exported to CSV', { employees: employees.length });
    toast.success('CSV exported — ready for local archiving');
    setExportOpen(false);
  };

  const handleRunAudit = async () => {
    const outcome = await runAudit();
    if (outcome.ok) {
      toast.success('ZAR Liability Audit dispatched — executive summary will be logged shortly');
      return;
    }
    switch (outcome.reason) {
      case 'duplicate':
        toast.info('Audit already in progress — hang tight, one run at a time.');
        break;
      case 'empty':
        toast.info('Add at least one employee before running the ZAR audit.');
        break;
      case 'negative':
        toast.error('Net liability is negative. Correct the flagged leave balances before auditing.');
        break;
      case 'failed':
        // The store surfaces a user-facing error banner + toast.
        break;
    }
  };

  const handleSignOut = async () => {
    try {
      await auth.signoutRedirect();
    } catch (err) {
      logger.error('Sign-out failed', { error: err });
      toast.error('Could not sign out. Please close this browser tab.');
    }
  };

  const userDisplayName =
    auth.user?.profile?.name ??
    auth.user?.profile?.preferred_username ??
    auth.user?.profile?.email ??
    'Municipality Officer';

  return (
    <div className="min-h-screen bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only z-50 rounded bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to main content
      </a>

      <AppHeader
        userDisplayName={userDisplayName}
        activeNav={activeMainNav}
        onNavChange={setActiveMainNav}
        onRefresh={() => void fetchAll()}
        isRefreshing={isLoading}
        onSignOut={() => void handleSignOut()}
        onOpenPrivacy={() => setPrivacyOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {error != null && (
        <div
          role="alert"
          className="flex items-start gap-3 border-b border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div className="flex-1">
            <p className="font-medium">Unable to complete the request</p>
            <p className="text-xs text-muted-foreground">{error}</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="size-6 shrink-0"
            onClick={clearError}
            aria-label="Dismiss error"
          >
            <X className="size-3.5" />
          </Button>
        </div>
      )}

      <main id="main-content" className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex items-center gap-2 rounded-lg bg-muted px-4 py-2.5 text-xs text-muted-foreground">
          <Building2 className="size-3" />
          <span>/</span>
          <span className="font-semibold text-[hsl(var(--forest))]">HR Leave Liability Provisioning</span>
          <span>/</span>
          <span>{activeMainNav === 'documents' ? 'Document Workspace' : 'Employee Ledger'}</span>
        </div>

        {activeMainNav === 'leave' ? (
          <div className="space-y-6">
            <KpiCards summary={summary} isLoading={isLoading && employees.length === 0} />

            <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3 shadow-sm">
              <Button
                onClick={handleAdd}
                className="bg-[hsl(var(--forest))] text-[hsl(var(--forest-foreground))] hover:bg-[hsl(var(--forest-dark))]"
              >
                <Plus className="size-4" />
                Add Employee
              </Button>
              <Button
                variant="outline"
                onClick={() => setCsvOpen(true)}
                className="border-[hsl(var(--forest))]/30 text-[hsl(var(--forest))] hover:bg-[hsl(var(--forest))]/5"
              >
                <Upload className="size-4" />
                Import CSV
              </Button>
              <Button
                variant="outline"
                onClick={() => setExportOpen(true)}
                disabled={employees.length === 0}
                className="border-[hsl(var(--gold))]/40 text-foreground hover:bg-[hsl(var(--gold))]/10"
              >
                <Download className="size-4" />
                Export CSV
              </Button>
            </div>

            <Tabs defaultValue="table" className="w-full">
              <TabsList className="bg-muted p-1">
                <TabsTrigger
                  value="table"
                  className="data-[state=active]:bg-[hsl(var(--gold))] data-[state=active]:text-[hsl(var(--gold-foreground))] data-[state=active]:shadow-sm"
                >
                  Master Table
                </TabsTrigger>
                <TabsTrigger
                  value="risk"
                  className="data-[state=active]:bg-[hsl(var(--gold))] data-[state=active]:text-[hsl(var(--gold-foreground))] data-[state=active]:shadow-sm"
                >
                  Risk Dashboard
                </TabsTrigger>
                <TabsTrigger
                  value="audit"
                  className="data-[state=active]:bg-[hsl(var(--gold))] data-[state=active]:text-[hsl(var(--gold-foreground))] data-[state=active]:shadow-sm"
                >
                  ZAR Audit
                </TabsTrigger>
              </TabsList>

              <TabsContent value="table" className="mt-4">
                <LedgerTable
                  employees={employees}
                  isLoading={isLoading}
                  onEdit={handleEdit}
                  onDelete={(e) => setDeleteTarget(e)}
                />
              </TabsContent>

              <TabsContent value="risk" className="mt-4">
                <RiskBoard employees={employees} />
              </TabsContent>

              <TabsContent value="audit" className="mt-4">
                <AuditPanel
                  summary={summary}
                  isAuditing={isAuditing}
                  lastAuditAt={lastAuditAt}
                  onRunAudit={() => void handleRunAudit()}
                />
              </TabsContent>
            </Tabs>
          </div>
        ) : (
          <DocumentWorkspace />
        )}
      </main>

      <EmployeeFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editing={editing}
        onSubmit={handleSubmit}
        isSubmitting={isSubmitting}
      />
      <CsvImportDialog
        open={csvOpen}
        onOpenChange={setCsvOpen}
        onImport={handleImport}
        existingEmployeeIds={employees.map((e) => e.employeeId)}
      />
      <DeleteEmployeeDialog
        target={deleteTarget}
        isDeleting={isDeleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteConfirmed()}
      />
      <ExportCsvDialog
        open={exportOpen}
        employeeCount={employees.length}
        onOpenChange={setExportOpen}
        onConfirm={handleExportConfirmed}
      />
      <PrivacyNoticeDialog open={privacyOpen} onOpenChange={setPrivacyOpen} />
      <LocalSettingsPanel open={settingsOpen} onOpenChange={setSettingsOpen} />

      <FloatingAgentChat title="NKANGALA Assistant" agentId={AGENT_ID} />
    </div>
  );
}

/**
 * Auth gate: branded loading, error, sign-in and signed-in states.
 * Standalone mode resolves the local operator profile; multi-profile mode
 * shows the sign-in screen until a profile is chosen.
 */
function AuthGate() {
  const auth = useAuth();

  React.useEffect(() => {
    document.title = BRANDING.pageTitle;
  }, []);

  const signIn = () => {
    auth.signinRedirect().catch((err: unknown) => {
      logger.error('Sign-in redirect failed', { error: err });
      toast.error('Could not start sign-in. Please try again.');
    });
  };

  React.useEffect(() => {
    if (auth.error != null) logger.error('Local auth error', { error: auth.error });
  }, [auth.error]);

  if (auth.isLoading) return <AuthLoadingScreen />;

  if (auth.error != null) {
    const errMsg = auth.error instanceof Error ? auth.error.message : String(auth.error);
    return (
      <AuthErrorScreen
        message={errMsg}
        onRetry={() => {
          void auth.removeUser();
          signIn();
        }}
      />
    );
  }

  if (!auth.isAuthenticated) return <SignInScreen onSignIn={signIn} />;

  return (
    <ErrorBoundary>
      <ProtectedApp />
    </ErrorBoundary>
  );
}

const App: React.FC = function App() {
  return (
    <>
      <GenesisAuth>
        <AuthGate />
      </GenesisAuth>
      <Toaster />
    </>
  );
};

export default App;
