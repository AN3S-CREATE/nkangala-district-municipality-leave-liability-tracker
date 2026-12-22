import { CRITICAL_THRESHOLD_ZAR, DIVISIONS } from '@/config/projects';

export interface Employee {
  id: string;
  employeeId: string;
  name: string;
  divisionId: string;
  dailyRateZar: number;
  openingBal: number;
  accrualRate: number;
  lessTaken: number;
  lessForfeit: number;
  closingBal: number;
  liabilityZar: number;
  status: 'crit' | 'opt';
  /** Data-quality warnings discovered while reading this row (never blocks rendering). */
  issues: string[];
}

/**
 * Business limits used by the UI and by the data layer. They are deliberately
 * generous: they reject impossible values (NaN, negatives where they make no
 * sense, absurd magnitudes) without second-guessing legitimate municipal data.
 * Tune here if the municipality's leave policy changes.
 */
export const EMPLOYEE_LIMITS = {
  employeeIdMaxLength: 64,
  nameMaxLength: 200,
  dailyRateMaxZar: 1_000_000,
  balanceDaysMax: 3650,
  accrualRateMax: 60,
  /** A closing balance below this is flagged for review (not rejected). */
  reviewClosingBalMin: -60,
  /** A closing balance above this is flagged for review (not rejected). */
  reviewClosingBalMax: 730,
} as const;

/** Coerces anything to a finite number, defaulting to 0. */
export function toFiniteNumber(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** Rounds to cents (half away from zero) so ZAR totals never drift through floating point. */
export function roundToCents(value: number): number {
  const n = toFiniteNumber(value);
  const scaled = n * 100;
  const rounded = Math.sign(scaled) * Math.round(Math.abs(scaled) + Number.EPSILON);
  return rounded / 100;
}

export function divisionLabel(divisionId: string): string {
  const key = divisionId.trim();
  if (key === '') return 'Unassigned';
  const byId = DIVISIONS.find((d) => d.id.toLowerCase() === key.toLowerCase());
  if (byId) return byId.label;
  const byLabel = DIVISIONS.find((d) => d.label.toLowerCase() === key.toLowerCase());
  return byLabel ? byLabel.label : key;
}

/**
 * Resolves a division value that may arrive as an option id (`cds`) or a label
 * ("Corporate Services") to the canonical id. Unknown values pass through so
 * custom divisions are never silently discarded.
 */
export function normalizeDivisionId(value: string): string {
  const key = value.trim();
  if (key === '') return '';
  const byId = DIVISIONS.find((d) => d.id.toLowerCase() === key.toLowerCase());
  if (byId) return byId.id;
  const byLabel = DIVISIONS.find((d) => d.label.toLowerCase() === key.toLowerCase());
  return byLabel ? byLabel.id : key;
}

export function computeClosingBal(input: {
  openingBal: number;
  accrualRate: number;
  lessTaken: number;
  lessForfeit: number;
}): number {
  const closing =
    toFiniteNumber(input.openingBal) +
    toFiniteNumber(input.accrualRate) -
    toFiniteNumber(input.lessTaken) -
    toFiniteNumber(input.lessForfeit);
  return roundToCents(closing);
}

export function computeLiability(closingBal: number, dailyRateZar: number): number {
  return roundToCents(toFiniteNumber(closingBal) * toFiniteNumber(dailyRateZar));
}

/**
 * A row is critical when its liability STRICTLY EXCEEDS the configured
 * threshold. At exactly the threshold it stays optimal; the boundary is
 * documented and covered by tests so it cannot drift silently.
 */
export function computeStatus(liabilityZar: number): 'crit' | 'opt' {
  return toFiniteNumber(liabilityZar) > CRITICAL_THRESHOLD_ZAR ? 'crit' : 'opt';
}

/** Single source of truth for status display labels — avoids drift across UI + CSV export. */
export const STATUS_LABEL: Record<Employee['status'], string> = {
  crit: '🚨 Critical Debt',
  opt: '✅ Optimal',
};

/** Plain-text (no emoji) variant for contexts like CSV export where emoji are undesirable. */
export const STATUS_LABEL_PLAIN: Record<Employee['status'], string> = {
  crit: 'Critical Debt',
  opt: 'Optimal',
};

export function statusLabel(status: Employee['status']): string {
  return STATUS_LABEL[status];
}

/** Recompute closing bal, liability, and status derived fields for an employee row. */
export function recomputeEmployee(
  e: Pick<Employee, 'openingBal' | 'accrualRate' | 'lessTaken' | 'lessForfeit' | 'dailyRateZar'>,
): Pick<Employee, 'closingBal' | 'liabilityZar' | 'status'> {
  const closingBal = computeClosingBal(e);
  const liabilityZar = computeLiability(closingBal, e.dailyRateZar);
  return { closingBal, liabilityZar, status: computeStatus(liabilityZar) };
}

/**
 * Non-blocking data-quality assessment for a leave row. Returns human-readable
 * warnings; an empty array means the row is internally consistent. These are
 * advisory (a negative balance can be legitimate when an employee owes days)
 * and must never prevent the ledger from rendering.
 */
export function assessEmployee(
  e: Pick<Employee, 'dailyRateZar' | 'openingBal' | 'accrualRate' | 'lessTaken' | 'lessForfeit' | 'closingBal'>,
): string[] {
  const issues: string[] = [];
  const numeric: Array<[string, number, string]> = [
    ['Daily rate', e.dailyRateZar, 'ZAR'],
    ['Opening balance', e.openingBal, 'days'],
    ['Accrual rate', e.accrualRate, 'days'],
    ['Less taken', e.lessTaken, 'days'],
    ['Less forf / payouts', e.lessForfeit, 'days'],
    ['Closing balance', e.closingBal, 'days'],
  ];
  for (const [label, value, unit] of numeric) {
    if (!Number.isFinite(value)) issues.push(`${label} is not a valid number (${unit}).`);
  }
  if (e.dailyRateZar < 0) issues.push('Daily rate is negative.');
  if (e.dailyRateZar === 0) issues.push('Daily rate is zero — liability will be zero.');
  if (e.accrualRate < 0) issues.push('Accrual rate is negative.');
  if (e.lessTaken < 0) issues.push('Less taken is negative.');
  if (e.lessForfeit < 0) issues.push('Less forf / payouts is negative.');
  if (e.closingBal < 0) issues.push(`Negative leave balance (${e.closingBal} days) — employee owes leave.`);
  if (e.closingBal < EMPLOYEE_LIMITS.reviewClosingBalMin) {
    issues.push(`Closing balance ${e.closingBal} is below the review floor (${EMPLOYEE_LIMITS.reviewClosingBalMin}).`);
  }
  if (e.closingBal > EMPLOYEE_LIMITS.reviewClosingBalMax) {
    issues.push(`Closing balance ${e.closingBal} exceeds the review ceiling (${EMPLOYEE_LIMITS.reviewClosingBalMax}).`);
  }
  return issues;
}

/** Field-keyed validation errors for a form or CSV row. Empty object means valid. */
export interface EmployeeValidationErrors {
  employeeId?: string;
  name?: string;
  divisionId?: string;
  dailyRateZar?: string;
  openingBal?: string;
  accrualRate?: string;
  lessTaken?: string;
  lessForfeit?: string;
}

export interface EmployeeInput {
  employeeId: string;
  name: string;
  divisionId: string;
  dailyRateZar: number;
  openingBal: number;
  accrualRate: number;
  lessTaken: number;
  lessForfeit: number;
}

/** Thrown when a write is attempted with blocking validation errors. */
export class EmployeeValidationError extends Error {
  readonly errors: EmployeeValidationErrors;

  constructor(errors: EmployeeValidationErrors) {
    const details = Object.values(errors).filter(Boolean).join(' ');
    super(details || 'Employee data is invalid.');
    this.name = 'EmployeeValidationError';
    this.errors = errors;
  }
}

function inRange(value: number, min: number, max: number): boolean {
  return Number.isFinite(value) && value >= min && value <= max;
}

/**
 * Blocking validation for data that is about to be written. The UI applies the
 * same rules it shows, and the data layer re-applies them (never trust callers).
 */
export function validateEmployeeInput(input: EmployeeInput): EmployeeValidationErrors {
  const errors: EmployeeValidationErrors = {};
  const employeeId = (input.employeeId ?? '').trim();
  const name = (input.name ?? '').trim();

  if (employeeId.length === 0) errors.employeeId = 'Employee ID is required.';
  else if (employeeId.length > EMPLOYEE_LIMITS.employeeIdMaxLength) {
    errors.employeeId = `Employee ID must be at most ${EMPLOYEE_LIMITS.employeeIdMaxLength} characters.`;
  }

  if (name.length === 0) errors.name = 'Employee name is required.';
  else if (name.length > EMPLOYEE_LIMITS.nameMaxLength) {
    errors.name = `Employee name must be at most ${EMPLOYEE_LIMITS.nameMaxLength} characters.`;
  }

  if ((input.divisionId ?? '').trim().length === 0) errors.divisionId = 'Cost centre / division is required.';

  if (!inRange(input.dailyRateZar, 0, EMPLOYEE_LIMITS.dailyRateMaxZar)) {
    errors.dailyRateZar = `Daily rate must be between 0 and ${EMPLOYEE_LIMITS.dailyRateMaxZar}.`;
  }
  if (!inRange(input.openingBal, -EMPLOYEE_LIMITS.balanceDaysMax, EMPLOYEE_LIMITS.balanceDaysMax)) {
    errors.openingBal = 'Opening balance is outside the accepted range.';
  }
  if (!inRange(input.accrualRate, 0, EMPLOYEE_LIMITS.accrualRateMax)) {
    errors.accrualRate = `Accrual rate must be between 0 and ${EMPLOYEE_LIMITS.accrualRateMax} days.`;
  }
  if (!inRange(input.lessTaken, 0, EMPLOYEE_LIMITS.balanceDaysMax)) {
    errors.lessTaken = 'Days taken is outside the accepted range.';
  }
  if (!inRange(input.lessForfeit, 0, EMPLOYEE_LIMITS.balanceDaysMax)) {
    errors.lessForfeit = 'Days forfeited / paid out is outside the accepted range.';
  }

  return errors;
}

export function hasValidationErrors(errors: EmployeeValidationErrors): boolean {
  return Object.keys(errors).length > 0;
}

export function formatZAR(value: number): string {
  return new Intl.NumberFormat('en-ZA', {
    style: 'currency',
    currency: 'ZAR',
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

/** Formats a day count without trailing zeros (24 → "24", 22.5 → "22.5"). */
export function formatDays(value: number): string {
  const n = toFiniteNumber(value);
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

export interface LiabilitySummary {
  totalLiability: number;
  employeesCount: number;
  criticalCount: number;
  optimalCount: number;
  /** Employees whose row carries at least one advisory data-quality issue. */
  flaggedCount: number;
  topFive: Employee[];
  byDivision: Array<{ divisionId: string; label: string; totalLiability: number; count: number }>;
}

export function summarize(employees: Employee[]): LiabilitySummary {
  const totalLiability = roundToCents(
    employees.reduce((sum, e) => sum + (Number.isFinite(e.liabilityZar) ? e.liabilityZar : 0), 0),
  );
  const criticalCount = employees.filter((e) => e.status === 'crit').length;
  const optimalCount = employees.length - criticalCount;
  const flaggedCount = employees.filter((e) => (e.issues?.length ?? 0) > 0).length;
  const topFive = [...employees]
    .sort((a, b) => b.liabilityZar - a.liabilityZar || a.name.localeCompare(b.name))
    .slice(0, 5);

  const byDivisionMap = new Map<string, { totalLiability: number; count: number }>();
  for (const e of employees) {
    const entry = byDivisionMap.get(e.divisionId) ?? { totalLiability: 0, count: 0 };
    entry.totalLiability += Number.isFinite(e.liabilityZar) ? e.liabilityZar : 0;
    entry.count += 1;
    byDivisionMap.set(e.divisionId, entry);
  }
  const byDivision = Array.from(byDivisionMap.entries())
    .map(([divisionId, v]) => ({
      divisionId,
      label: divisionLabel(divisionId),
      totalLiability: roundToCents(v.totalLiability),
      count: v.count,
    }))
    .sort((a, b) => b.totalLiability - a.totalLiability);

  return {
    totalLiability,
    employeesCount: employees.length,
    criticalCount,
    optimalCount,
    flaggedCount,
    topFive,
    byDivision,
  };
}
