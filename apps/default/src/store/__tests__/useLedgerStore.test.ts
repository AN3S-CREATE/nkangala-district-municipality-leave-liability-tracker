import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/employeeData', () => ({
  fetchEmployees: vi.fn(),
  addEmployee: vi.fn(),
  editEmployee: vi.fn(),
  removeEmployee: vi.fn(),
}));

vi.mock('@/lib/genesis-flows', () => ({
  runFlow: vi.fn(),
}));

import { addEmployee, editEmployee, fetchEmployees, removeEmployee } from '@/lib/employeeData';
import { runFlow } from '@/lib/genesis-flows';
import { AUDIT_FLOW_ID } from '@/config/projects';
import { summarize, type Employee } from '@/lib/leaveLogic';
import { todayInSouthAfrica } from '@/lib/date';
import { useLedgerStore } from '@/store/useLedgerStore';

function employee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: 'node-1',
    employeeId: 'EMP-001',
    name: 'Test Employee',
    divisionId: 'cds',
    dailyRateZar: 100,
    openingBal: 10,
    accrualRate: 24,
    lessTaken: 4,
    lessForfeit: 0,
    closingBal: 30,
    liabilityZar: 3000,
    status: 'opt',
    issues: [],
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const fetchMock = vi.mocked(fetchEmployees);
const addMock = vi.mocked(addEmployee);
const editMock = vi.mocked(editEmployee);
const removeMock = vi.mocked(removeEmployee);
const runFlowMock = vi.mocked(runFlow);

function resetStore(): void {
  useLedgerStore.setState({
    employees: [],
    summary: summarize([]),
    isLoading: false,
    error: null,
    isAuditing: false,
    lastAuditAt: null,
    lastFetchAt: null,
    isImporting: false,
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  addMock.mockReset();
  editMock.mockReset();
  removeMock.mockReset();
  runFlowMock.mockReset();
  resetStore();
});

describe('fetchAll', () => {
  it('loads employees, recomputes the summary and stamps lastFetchAt', async () => {
    fetchMock.mockResolvedValue([employee({ id: 'a', liabilityZar: 100 }), employee({ id: 'b', liabilityZar: 200 })]);
    await useLedgerStore.getState().fetchAll();
    const state = useLedgerStore.getState();
    expect(state.employees).toHaveLength(2);
    expect(state.summary.totalLiability).toBe(300);
    expect(state.isLoading).toBe(false);
    expect(state.lastFetchAt).not.toBeNull();
  });

  it('stores a user-facing error when the gateway fails', async () => {
    fetchMock.mockRejectedValue(new Error('gateway exploded: internal host 10.0.0.5'));
    await useLedgerStore.getState().fetchAll();
    const state = useLedgerStore.getState();
    expect(state.error).toBe('Failed to load the leave ledger.');
    expect(state.error).not.toContain('10.0.0.5');
    expect(state.isLoading).toBe(false);
  });

  it('discards a stale response so the newest fetch wins', async () => {
    const first = deferred<Employee[]>();
    const second = deferred<Employee[]>();
    fetchMock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

    const p1 = useLedgerStore.getState().fetchAll();
    const p2 = useLedgerStore.getState().fetchAll();

    second.resolve([employee({ id: 'new', employeeId: 'EMP-NEW' })]);
    await p2;
    first.resolve([employee({ id: 'old', employeeId: 'EMP-OLD' })]);
    await p1;

    expect(useLedgerStore.getState().employees.map((e) => e.id)).toEqual(['new']);
  });
});

describe('mutations', () => {
  it('createEmployee writes then refreshes', async () => {
    addMock.mockResolvedValue(undefined);
    fetchMock.mockResolvedValue([employee({ id: 'a' })]);
    await useLedgerStore.getState().createEmployee({
      employeeId: 'EMP-1',
      name: 'A',
      divisionId: 'cds',
      dailyRateZar: 100,
      openingBal: 0,
      accrualRate: 24,
      lessTaken: 0,
      lessForfeit: 0,
    });
    expect(addMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not refresh when the write fails, and propagates the error', async () => {
    addMock.mockRejectedValue(new Error('write failed'));
    await expect(
      useLedgerStore.getState().createEmployee({
        employeeId: 'EMP-1',
        name: 'A',
        divisionId: 'cds',
        dailyRateZar: 100,
        openingBal: 0,
        accrualRate: 24,
        lessTaken: 0,
        lessForfeit: 0,
      }),
    ).rejects.toThrow('write failed');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('updateEmployee and deleteEmployee delegate to the data layer', async () => {
    editMock.mockResolvedValue(undefined);
    removeMock.mockResolvedValue(undefined);
    fetchMock.mockResolvedValue([]);
    const input = {
      employeeId: 'EMP-1',
      name: 'A',
      divisionId: 'cds',
      dailyRateZar: 100,
      openingBal: 0,
      accrualRate: 24,
      lessTaken: 0,
      lessForfeit: 0,
    };
    await useLedgerStore.getState().updateEmployee('node-1', input);
    await useLedgerStore.getState().deleteEmployee('node-1');
    expect(editMock).toHaveBeenCalledWith('node-1', input, undefined);
    expect(removeMock).toHaveBeenCalledWith('node-1');
  });

  it('clearError dismisses the banner state', () => {
    useLedgerStore.setState({ error: 'boom' });
    useLedgerStore.getState().clearError();
    expect(useLedgerStore.getState().error).toBeNull();
  });
});

describe('bulkImport', () => {
  const input = (employeeId: string) => ({
    employeeId,
    name: `Name ${employeeId}`,
    divisionId: 'cds',
    dailyRateZar: 100,
    openingBal: 0,
    accrualRate: 24,
    lessTaken: 0,
    lessForfeit: 0,
  });

  it('counts duplicates (existing and in-batch) and per-row failures', async () => {
    useLedgerStore.setState({ employees: [employee({ employeeId: 'EMP-1' })] });
    addMock.mockImplementation(async (row) => {
      if (row.employeeId === 'EMP-3') throw new Error('write failed');
    });
    fetchMock.mockResolvedValue([]);

    const result = await useLedgerStore.getState().bulkImport([
      input('EMP-1'), // duplicate of existing
      input('EMP-2'), // ok
      input('EMP-2'), // duplicate in batch
      input('EMP-3'), // write failure
    ]);

    expect(result.succeeded).toBe(1);
    expect(result.failed).toBe(3);
    expect(result.errors).toHaveLength(3);
    expect(useLedgerStore.getState().isImporting).toBe(false);
  });

  it('rejects an overlapping import synchronously', async () => {
    useLedgerStore.setState({ isImporting: true });
    const result = await useLedgerStore.getState().bulkImport([input('EMP-1')]);
    expect(result.rejected).toBe(true);
    expect(addMock).not.toHaveBeenCalled();
  });
});

describe('runAudit', () => {
  it('refuses when the ledger is empty', async () => {
    expect(await useLedgerStore.getState().runAudit()).toEqual({ ok: false, reason: 'empty' });
    expect(runFlowMock).not.toHaveBeenCalled();
  });

  it('refuses when net liability is negative (the automation schema rejects it)', async () => {
    useLedgerStore.setState({ employees: [employee({ liabilityZar: -100 })] });
    expect(await useLedgerStore.getState().runAudit()).toEqual({ ok: false, reason: 'negative' });
    expect(runFlowMock).not.toHaveBeenCalled();
  });

  it('rejects an overlapping audit synchronously', async () => {
    useLedgerStore.setState({ employees: [employee()], isAuditing: true });
    expect(await useLedgerStore.getState().runAudit()).toEqual({ ok: false, reason: 'duplicate' });
    expect(runFlowMock).not.toHaveBeenCalled();
  });

  it('dispatches the flow with truthful, locally-dated figures', async () => {
    runFlowMock.mockResolvedValue({ flowRunId: 'run-1' });
    useLedgerStore.setState({
      employees: [
        employee({ id: 'a', employeeId: 'EMP-1', liabilityZar: 60000, status: 'crit' }),
        employee({ id: 'b', employeeId: 'EMP-2', liabilityZar: 1000, status: 'opt' }),
      ],
    });

    const outcome = await useLedgerStore.getState().runAudit();
    expect(outcome).toEqual({ ok: true });
    expect(runFlowMock).toHaveBeenCalledTimes(1);

    const [flowId, payload] = runFlowMock.mock.calls[0]!;
    expect(flowId).toBe(AUDIT_FLOW_ID);
    expect(payload).toMatchObject({
      totalLiability: 61000,
      employeesCount: 2,
      criticalCount: 1,
      auditDate: todayInSouthAfrica(),
    });
    const topFive = JSON.parse(String(payload?.topFiveJson)) as Array<{ employeeId: string }>;
    expect(topFive.map((e) => e.employeeId)).toEqual(['EMP-1', 'EMP-2']);
    expect(useLedgerStore.getState().lastAuditAt).not.toBeNull();
    expect(useLedgerStore.getState().isAuditing).toBe(false);
  });

  it('surfaces a flow failure and clears the in-flight flag', async () => {
    runFlowMock.mockRejectedValue(new Error('flow down'));
    useLedgerStore.setState({ employees: [employee()] });
    expect(await useLedgerStore.getState().runAudit()).toEqual({ ok: false, reason: 'failed' });
    expect(useLedgerStore.getState().error).toBe('The ZAR audit could not be dispatched.');
    expect(useLedgerStore.getState().isAuditing).toBe(false);
  });
});
