import { describe, expect, it } from 'vitest';
import { CRITICAL_THRESHOLD_ZAR } from '@/config/projects';
import {
  assessEmployee,
  computeClosingBal,
  computeLiability,
  computeStatus,
  divisionLabel,
  formatDays,
  formatZAR,
  hasValidationErrors,
  normalizeDivisionId,
  recomputeEmployee,
  summarize,
  validateEmployeeInput,
  type Employee,
} from '@/lib/leaveLogic';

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

describe('computeClosingBal', () => {
  it('adds accrual and subtracts taken/forfeited days', () => {
    expect(computeClosingBal({ openingBal: 10, accrualRate: 24, lessTaken: 4, lessForfeit: 2 })).toBe(28);
  });

  it('rounds to two decimals instead of drifting on floating point', () => {
    expect(computeClosingBal({ openingBal: 0.1, accrualRate: 0.2, lessTaken: 0, lessForfeit: 0 })).toBe(0.3);
  });

  it('treats non-finite inputs as zero rather than poisoning the result', () => {
    expect(computeClosingBal({ openingBal: Number.NaN, accrualRate: 5, lessTaken: 0, lessForfeit: 0 })).toBe(5);
    expect(
      computeClosingBal({ openingBal: 1, accrualRate: Number.POSITIVE_INFINITY, lessTaken: 0, lessForfeit: 0 }),
    ).toBe(1);
  });
});

describe('computeLiability', () => {
  it('multiplies days by the daily rate', () => {
    expect(computeLiability(30, 100)).toBe(3000);
  });

  it('rounds to cents', () => {
    expect(computeLiability(22.5, 123.456)).toBe(2777.76);
    expect(computeLiability(3.333, 3)).toBe(10);
  });

  it('returns zero for non-finite operands', () => {
    expect(computeLiability(Number.NaN, 100)).toBe(0);
    expect(computeLiability(10, Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('computeStatus', () => {
  it('stays optimal at exactly the threshold and turns critical above it', () => {
    expect(computeStatus(CRITICAL_THRESHOLD_ZAR - 0.01)).toBe('opt');
    expect(computeStatus(CRITICAL_THRESHOLD_ZAR)).toBe('opt');
    expect(computeStatus(CRITICAL_THRESHOLD_ZAR + 0.01)).toBe('crit');
  });

  it('treats non-finite liability as optimal (never critical)', () => {
    expect(computeStatus(Number.NaN)).toBe('opt');
  });
});

describe('recomputeEmployee', () => {
  it('derives closing balance, liability and status together', () => {
    const result = recomputeEmployee({
      openingBal: 20,
      accrualRate: 24,
      lessTaken: 10,
      lessForfeit: 4,
      dailyRateZar: 500,
    });
    expect(result).toEqual({ closingBal: 30, liabilityZar: 15000, status: 'opt' });
  });
});

describe('assessEmployee', () => {
  const base = {
    dailyRateZar: 100,
    openingBal: 10,
    accrualRate: 24,
    lessTaken: 4,
    lessForfeit: 0,
    closingBal: 30,
  };

  it('returns no issues for a consistent row', () => {
    expect(assessEmployee(base)).toEqual([]);
  });

  it('flags a negative balance but does not reject it', () => {
    const issues = assessEmployee({ ...base, closingBal: -5 });
    expect(issues.join(' ')).toContain('Negative leave balance');
  });

  it('flags a zero or negative daily rate', () => {
    expect(assessEmployee({ ...base, dailyRateZar: 0 }).join(' ')).toContain('zero');
    expect(assessEmployee({ ...base, dailyRateZar: -1 }).join(' ')).toContain('negative');
  });

  it('flags non-finite day values', () => {
    expect(assessEmployee({ ...base, openingBal: Number.NaN }).join(' ')).toContain('not a valid number');
  });

  it('flags balances beyond the review ceiling', () => {
    expect(assessEmployee({ ...base, closingBal: 1000 }).join(' ')).toContain('review ceiling');
  });
});

describe('validateEmployeeInput', () => {
  const valid = {
    employeeId: 'EMP-001',
    name: 'Test Employee',
    divisionId: 'cds',
    dailyRateZar: 100,
    openingBal: 10,
    accrualRate: 24,
    lessTaken: 4,
    lessForfeit: 0,
  };

  it('accepts a valid row', () => {
    expect(hasValidationErrors(validateEmployeeInput(valid))).toBe(false);
  });

  it('requires an employee id and name', () => {
    const errors = validateEmployeeInput({ ...valid, employeeId: '  ', name: '' });
    expect(errors.employeeId).toBeDefined();
    expect(errors.name).toBeDefined();
  });

  it('enforces id/name length limits', () => {
    const errors = validateEmployeeInput({
      ...valid,
      employeeId: 'x'.repeat(65),
      name: 'y'.repeat(201),
    });
    expect(errors.employeeId).toContain('64');
    expect(errors.name).toContain('200');
  });

  it('rejects negative and absurd numeric values', () => {
    const errors = validateEmployeeInput({
      ...valid,
      dailyRateZar: -1,
      accrualRate: 61,
      lessTaken: -2,
      lessForfeit: -1,
      openingBal: 4000,
    });
    expect(errors.dailyRateZar).toBeDefined();
    expect(errors.accrualRate).toBeDefined();
    expect(errors.lessTaken).toBeDefined();
    expect(errors.lessForfeit).toBeDefined();
    expect(errors.openingBal).toBeDefined();
  });

  it('rejects NaN (the form can produce it from a malformed number input)', () => {
    expect(validateEmployeeInput({ ...valid, dailyRateZar: Number.NaN }).dailyRateZar).toBeDefined();
  });

  it('requires a division', () => {
    expect(validateEmployeeInput({ ...valid, divisionId: ' ' }).divisionId).toBeDefined();
  });
});

describe('division helpers', () => {
  it('resolves ids and labels to the canonical id', () => {
    expect(normalizeDivisionId('cds')).toBe('cds');
    expect(normalizeDivisionId('Corporate Services')).toBe('cds');
    expect(normalizeDivisionId('  BUDGET & TREASURY ')).toBe('bts');
    expect(normalizeDivisionId('custom-division')).toBe('custom-division');
    expect(normalizeDivisionId('')).toBe('');
  });

  it('labels ids, labels, unknown values and empty values', () => {
    expect(divisionLabel('cds')).toBe('Corporate Services');
    expect(divisionLabel('Corporate Services')).toBe('Corporate Services');
    expect(divisionLabel('custom')).toBe('custom');
    expect(divisionLabel('')).toBe('Unassigned');
  });
});

describe('formatZAR', () => {
  it('renders currency for finite values', () => {
    expect(formatZAR(1234.5)).toContain('1');
    expect(formatZAR(-50)).toContain('50');
  });

  it('never renders NaN or Infinity', () => {
    expect(formatZAR(Number.NaN)).toBe(formatZAR(0));
    expect(formatZAR(Number.POSITIVE_INFINITY)).toBe(formatZAR(0));
  });
});

describe('formatDays', () => {
  it('drops trailing zeros for fractional days', () => {
    expect(formatDays(24)).toBe('24');
    expect(formatDays(22.5)).toBe('22.5');
    expect(formatDays(Number.NaN)).toBe('0');
  });
});

describe('summarize', () => {
  it('returns a zeroed summary for an empty ledger', () => {
    const summary = summarize([]);
    expect(summary.totalLiability).toBe(0);
    expect(summary.employeesCount).toBe(0);
    expect(summary.criticalCount).toBe(0);
    expect(summary.optimalCount).toBe(0);
    expect(summary.flaggedCount).toBe(0);
    expect(summary.topFive).toEqual([]);
    expect(summary.byDivision).toEqual([]);
  });

  it('aggregates totals, status counts and divisions', () => {
    const summary = summarize([
      employee({ id: '1', divisionId: 'cds', liabilityZar: 100, status: 'opt' }),
      employee({ id: '2', divisionId: 'cds', liabilityZar: 200, status: 'crit' }),
      employee({ id: '3', divisionId: 'bts', liabilityZar: 50, status: 'opt', issues: ['warn'] }),
    ]);
    expect(summary.totalLiability).toBe(350);
    expect(summary.employeesCount).toBe(3);
    expect(summary.criticalCount).toBe(1);
    expect(summary.optimalCount).toBe(2);
    expect(summary.flaggedCount).toBe(1);
    expect(summary.byDivision[0]).toEqual({
      divisionId: 'cds',
      label: 'Corporate Services',
      totalLiability: 300,
      count: 2,
    });
  });

  it('ranks the top five by liability with a deterministic name tie-break', () => {
    const rows = [
      employee({ id: 'a', name: 'Zed', liabilityZar: 100 }),
      employee({ id: 'b', name: 'Amy', liabilityZar: 100 }),
      employee({ id: 'c', name: 'Cara', liabilityZar: 500 }),
      employee({ id: 'd', name: 'Dan', liabilityZar: 400 }),
      employee({ id: 'e', name: 'Eve', liabilityZar: 300 }),
      employee({ id: 'f', name: 'Fay', liabilityZar: 200 }),
    ];
    const top = summarize(rows).topFive;
    expect(top).toHaveLength(5);
    expect(top.map((e) => e.id)).toEqual(['c', 'd', 'e', 'f', 'b']);
  });

  it('ignores non-finite liability values instead of corrupting the total', () => {
    const summary = summarize([
      employee({ id: '1', liabilityZar: 100 }),
      employee({ id: '2', liabilityZar: Number.NaN }),
    ]);
    expect(summary.totalLiability).toBe(100);
  });
});
