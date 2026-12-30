import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/genesis-data', () => {
  const getFieldValue = (node: { fieldValues: Record<string, unknown> }, ...keys: string[]) => {
    for (const key of keys) {
      const value = node.fieldValues[key];
      if (value != null) return typeof value === 'string' ? value : String(value);
    }
    return null;
  };
  const getFieldNumber = (node: { fieldValues: Record<string, unknown> }, ...keys: string[]) => {
    const raw = getFieldValue(node, ...keys);
    if (raw == null || raw.trim() === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };
  return {
    getNodes: vi.fn(),
    createNode: vi.fn(),
    updateNode: vi.fn(),
    deleteNode: vi.fn(),
    getFieldValue,
    getFieldNumber,
  };
});

import { createNode, deleteNode, getNodes, updateNode, type GenesisNode } from '@/lib/genesis-data';
import { addEmployee, editEmployee, fetchEmployees, nodeToEmployee, removeEmployee } from '@/lib/employeeData';
import { EmployeeValidationError } from '@/lib/leaveLogic';

function node(fields: Record<string, string>, id = 'node-1'): GenesisNode {
  return { id, fieldValues: fields, parentId: null };
}

const DISPLAY_FIELDS: Record<string, string> = {
  'Employee ID': 'EMP-001',
  'Employee Name': 'Thabo Mokoena',
  'Cost Centre / Division': 'cds',
  'Daily Rate ZAR': '250',
  'Opening Bal': '10',
  'Accrual Rate': '24',
  'Less Taken': '4',
  'Less Forf / Payouts': '0',
  'Closing Bal': '30',
  'Provisioning Liability ZAR': '7500',
  'Liability Status': 'opt',
};

beforeEach(() => {
  vi.mocked(getNodes).mockReset();
  vi.mocked(createNode).mockReset();
  vi.mocked(updateNode).mockReset();
  vi.mocked(deleteNode).mockReset();
});

describe('nodeToEmployee', () => {
  it('maps display-name fields and recomputes derived values', () => {
    const employee = nodeToEmployee(node(DISPLAY_FIELDS));
    expect(employee.employeeId).toBe('EMP-001');
    expect(employee.name).toBe('Thabo Mokoena');
    expect(employee.divisionId).toBe('cds');
    expect(employee.dailyRateZar).toBe(250);
    expect(employee.closingBal).toBe(30);
    expect(employee.liabilityZar).toBe(7500);
    expect(employee.status).toBe('opt');
    expect(employee.issues).toEqual([]);
  });

  it('falls back to stable field paths when display-name keys are absent', () => {
    const employee = nodeToEmployee(
      node({
        '/attributes/@e1d02': 'EMP-002',
        '/attributes/@nam3x': 'Nomvula Dlamini',
        '/attributes/@ccd9k': 'bts',
        '/attributes/@rat7q': '300',
        '/attributes/@opn4w': '5',
        '/attributes/@acr8z': '24',
        '/attributes/@tkn2m': '1',
        '/attributes/@frf5p': '2',
      }),
    );
    expect(employee.employeeId).toBe('EMP-002');
    expect(employee.name).toBe('Nomvula Dlamini');
    expect(employee.closingBal).toBe(26);
    expect(employee.liabilityZar).toBe(7800);
    expect(employee.status).toBe('opt');
  });

  it('flags stored derived values that disagree with the recomputation', () => {
    const employee = nodeToEmployee(
      node({ ...DISPLAY_FIELDS, 'Closing Bal': '999', 'Provisioning Liability ZAR': '1', 'Liability Status': 'crit' }),
    );
    expect(employee.closingBal).toBe(30);
    expect(employee.issues.join(' ')).toContain('Stored closing balance');
    expect(employee.issues.join(' ')).toContain('Stored liability');
    expect(employee.issues.join(' ')).toContain('Stored status');
  });

  it('normalizes emoji/label status values', () => {
    const employee = nodeToEmployee(node({ ...DISPLAY_FIELDS, 'Liability Status': '🚨 Critical Debt' }));
    expect(employee.issues.join(' ')).toContain('Stored status');
  });

  it('coerces malformed numbers to zero and flags the row', () => {
    const employee = nodeToEmployee(node({ ...DISPLAY_FIELDS, 'Daily Rate ZAR': 'abc', 'Opening Bal': '' }));
    expect(employee.dailyRateZar).toBe(0);
    expect(employee.openingBal).toBe(0);
    expect(employee.issues.length).toBeGreaterThan(0);
  });

  it('flags missing identity fields', () => {
    const employee = nodeToEmployee(node({ ...DISPLAY_FIELDS, 'Employee ID': '', 'Employee Name': ' ' }));
    expect(employee.issues.join(' ')).toContain('Employee ID is missing');
    expect(employee.issues.join(' ')).toContain('Employee name is missing');
  });
});

describe('employee CRUD', () => {
  it('fetchEmployees reads the ledger project and maps every row', async () => {
    vi.mocked(getNodes).mockResolvedValue([node(DISPLAY_FIELDS, 'a'), node(DISPLAY_FIELDS, 'b')]);
    const employees = await fetchEmployees();
    expect(getNodes).toHaveBeenCalledWith('qQEiUbSedm69y2S8');
    expect(employees).toHaveLength(2);
    expect(employees.map((e) => e.id)).toEqual(['a', 'b']);
  });

  it('addEmployee writes validated fields, derived values, text and owner', async () => {
    vi.mocked(createNode).mockResolvedValue('created-node-id');
    await addEmployee(
      {
        employeeId: ' EMP-010 ',
        name: ' Zanele Mahlangu ',
        divisionId: 'cs',
        dailyRateZar: 100.005,
        openingBal: 10,
        accrualRate: 24,
        lessTaken: 4,
        lessForfeit: 0,
      },
      'owner-1',
    );
    expect(createNode).toHaveBeenCalledTimes(1);
    const [projectId, fields] = vi.mocked(createNode).mock.calls[0]!;
    expect(projectId).toBe('qQEiUbSedm69y2S8');
    expect(fields['Employee ID']).toBe('EMP-010');
    expect(fields['Employee Name']).toBe('Zanele Mahlangu');
    expect(fields['Daily Rate ZAR']).toBe('100.01');
    expect(fields['Closing Bal']).toBe('30');
    expect(fields['Provisioning Liability ZAR']).toBe('3000.3');
    expect(fields['Owner ID']).toBe('owner-1');
    expect(fields['/text']).toBe('EMP-010 — Zanele Mahlangu');
  });

  it('addEmployee rejects invalid input before touching the gateway', async () => {
    await expect(
      addEmployee({
        employeeId: '',
        name: '',
        divisionId: 'cds',
        dailyRateZar: 100,
        openingBal: 0,
        accrualRate: 24,
        lessTaken: 0,
        lessForfeit: 0,
      }),
    ).rejects.toBeInstanceOf(EmployeeValidationError);
    expect(createNode).not.toHaveBeenCalled();
  });

  it('editEmployee patches the existing node', async () => {
    vi.mocked(updateNode).mockResolvedValue(undefined);
    await editEmployee('node-9', {
      employeeId: 'EMP-9',
      name: 'Someone',
      divisionId: 'ts',
      dailyRateZar: 50,
      openingBal: 0,
      accrualRate: 24,
      lessTaken: 0,
      lessForfeit: 0,
    });
    expect(updateNode).toHaveBeenCalledTimes(1);
    expect(vi.mocked(updateNode).mock.calls[0]![0]).toBe('qQEiUbSedm69y2S8');
    expect(vi.mocked(updateNode).mock.calls[0]![1]).toBe('node-9');
  });

  it('removeEmployee deletes the node', async () => {
    vi.mocked(deleteNode).mockResolvedValue(undefined);
    await removeEmployee('node-9');
    expect(deleteNode).toHaveBeenCalledWith('qQEiUbSedm69y2S8', 'node-9');
  });
});
