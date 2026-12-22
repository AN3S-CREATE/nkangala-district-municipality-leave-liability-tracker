import { create } from 'zustand';
import {
  fetchEmployees,
  addEmployee,
  editEmployee,
  removeEmployee,
} from '@/lib/employeeData';
import { summarize, type Employee, type EmployeeInput, type LiabilitySummary } from '@/lib/leaveLogic';
import { runFlow } from '@/lib/genesis-flows';
import { AUDIT_FLOW_ID } from '@/config/projects';
import { logger } from '@/lib/logger';
import { todayInSouthAfrica } from '@/lib/date';
import { userFacingError } from '@/lib/userFacingError';

export interface BulkImportResult {
  succeeded: number;
  failed: number;
  /** True when a previous import was still in flight and this call was a no-op. */
  rejected?: boolean;
  /** Row-level reasons for rejected rows (already free of personal data beyond the id). */
  errors: string[];
}

export type AuditOutcome =
  | { ok: true }
  | { ok: false; reason: 'duplicate' | 'empty' | 'negative' | 'failed' };

interface LedgerState {
  employees: Employee[];
  summary: LiabilitySummary;
  isLoading: boolean;
  error: string | null;
  isAuditing: boolean;
  lastAuditAt: string | null;
  lastFetchAt: string | null;
  isImporting: boolean;

  fetchAll: () => Promise<void>;
  clearError: () => void;
  createEmployee: (input: EmployeeInput, ownerId?: string) => Promise<void>;
  updateEmployee: (nodeId: string, input: EmployeeInput, ownerId?: string) => Promise<void>;
  deleteEmployee: (nodeId: string) => Promise<void>;
  bulkImport: (inputs: EmployeeInput[], ownerId?: string) => Promise<BulkImportResult>;
  runAudit: () => Promise<AuditOutcome>;
}

/**
 * Monotonically increasing token used to discard stale fetchAll() responses.
 *
 * Every call starts its own fresh request (never joins an in-flight one) so a
 * fetch issued right after a mutation (create/update/delete) always reflects
 * that mutation — joining an older in-flight request could silently drop the
 * just-written change. The token instead guarantees "last call wins": if two
 * fetchAll() calls overlap, only the response of the most recently started
 * one is applied to state, so a slow earlier response can never clobber a
 * faster, more recent one.
 */
let fetchAllRequestToken = 0;

export const useLedgerStore = create<LedgerState>((set, get) => ({
  employees: [],
  summary: summarize([]),
  isLoading: false,
  error: null,
  isAuditing: false,
  lastAuditAt: null,
  lastFetchAt: null,
  isImporting: false,

  clearError: () => set({ error: null }),

  fetchAll: async () => {
    const token = ++fetchAllRequestToken;
    set({ isLoading: true, error: null });
    try {
      const employees = await fetchEmployees();
      // A newer fetchAll() started after this one — let it win instead.
      if (token !== fetchAllRequestToken) return;
      set({
        employees,
        summary: summarize(employees),
        isLoading: false,
        lastFetchAt: new Date().toISOString(),
      });
      logger.debug('Ledger loaded', { employees: employees.length });
    } catch (err) {
      if (token !== fetchAllRequestToken) return;
      logger.error('Ledger load failed', { error: err });
      set({
        error: userFacingError(err, 'Failed to load the leave ledger.'),
        isLoading: false,
      });
    }
  },

  createEmployee: async (input, ownerId) => {
    await addEmployee(input, ownerId);
    logger.info('Employee created');
    await get().fetchAll();
  },

  updateEmployee: async (nodeId, input, ownerId) => {
    await editEmployee(nodeId, input, ownerId);
    logger.info('Employee updated');
    await get().fetchAll();
  },

  deleteEmployee: async (nodeId) => {
    await removeEmployee(nodeId);
    logger.info('Employee removed');
    await get().fetchAll();
  },

  bulkImport: async (inputs, ownerId) => {
    // Same synchronous data-layer guard as runAudit(): the dialog's "Import"
    // button disables on isImporting, but that only takes effect after React
    // commits a re-render. A rapid double-click (or a second call site) could
    // otherwise kick off two overlapping imports writing the same rows twice.
    if (get().isImporting) {
      return { succeeded: 0, failed: 0, rejected: true, errors: [] };
    }

    set({ isImporting: true });
    let succeeded = 0;
    let failed = 0;
    const errors: string[] = [];
    const knownIds = new Set(
      get().employees.map((e) => e.employeeId.trim().toLowerCase()).filter(Boolean),
    );

    try {
      for (const [index, input] of inputs.entries()) {
        const rowNo = index + 2; // CSV header is row 1
        const idKey = input.employeeId.trim().toLowerCase();
        if (idKey !== '' && knownIds.has(idKey)) {
          failed += 1;
          errors.push(`Row ${rowNo}: Employee ID "${input.employeeId}" already exists in the ledger.`);
          continue;
        }
        try {
          await addEmployee(input, ownerId);
          succeeded += 1;
          if (idKey !== '') knownIds.add(idKey);
        } catch (err) {
          failed += 1;
          errors.push(`Row ${rowNo}: ${err instanceof Error ? err.message : 'import failed'}`);
        }
      }
      await get().fetchAll();
      logger.info('Bulk import finished', { succeeded, failed });
      return { succeeded, failed, errors };
    } finally {
      set({ isImporting: false });
    }
  },

  runAudit: async () => {
    // Synchronous guard at the data layer, not just the UI: the "Run ZAR Audit"
    // button disables on isAuditing, but that disable only takes effect after
    // React commits a re-render. A rapid double-click/double-tap (or any other
    // future call site) can fire twice before that commit lands. Checking
    // get().isAuditing here is a synchronous read-then-set with no await in
    // between, so a second overlapping call is rejected immediately.
    if (get().isAuditing) return { ok: false, reason: 'duplicate' };

    const { employees } = get();
    if (employees.length === 0) return { ok: false, reason: 'empty' };

    const summary = summarize(employees);
    // The audit automation's trigger schema requires totalLiability >= 0.
    // A negative net liability means the data needs correcting first; sending
    // a clamped figure would misstate the municipality's exposure.
    if (summary.totalLiability < 0) return { ok: false, reason: 'negative' };

    set({ isAuditing: true, error: null });
    try {
      const topFiveJson = JSON.stringify(
        summary.topFive.map((e) => ({
          employeeId: e.employeeId,
          name: e.name,
          division: e.divisionId,
          liabilityZar: e.liabilityZar,
        })),
      );
      await runFlow(AUDIT_FLOW_ID, {
        totalLiability: summary.totalLiability,
        employeesCount: summary.employeesCount,
        criticalCount: summary.criticalCount,
        topFiveJson,
        auditDate: todayInSouthAfrica(),
      });
      set({ isAuditing: false, lastAuditAt: new Date().toISOString() });
      logger.info('ZAR audit dispatched', {
        employees: summary.employeesCount,
        critical: summary.criticalCount,
      });
      return { ok: true };
    } catch (err) {
      logger.error('ZAR audit failed', { error: err });
      set({
        error: userFacingError(err, 'The ZAR audit could not be dispatched.'),
        isAuditing: false,
      });
      return { ok: false, reason: 'failed' };
    }
  },
}));
