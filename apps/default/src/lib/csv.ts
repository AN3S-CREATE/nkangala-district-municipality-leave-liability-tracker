import Papa from 'papaparse';
import {
  STATUS_LABEL_PLAIN,
  hasValidationErrors,
  normalizeDivisionId,
  validateEmployeeInput,
  type Employee,
  type EmployeeInput,
} from '@/lib/leaveLogic';

export const MAX_IMPORT_ROWS = 5000;

const HEADERS = [
  'Employee ID',
  'Employee Name',
  'Cost Centre / Division',
  'Daily Rate ZAR',
  'Opening Bal',
  'Accrual Rate',
  'Less Taken',
  'Less Forf / Payouts',
  'Closing Bal',
  'Provisioning Liability ZAR',
  'Liability Status',
] as const;

/** Accepted header aliases (case-insensitive, BOM/whitespace tolerant). */
const HEADER_ALIASES: Record<string, string> = {
  'employee id': 'Employee ID',
  'emp id': 'Employee ID',
  employee_id: 'Employee ID',
  'employee name': 'Employee Name',
  name: 'Employee Name',
  'cost centre / division': 'Cost Centre / Division',
  'cost centre': 'Cost Centre / Division',
  division: 'Cost Centre / Division',
  'daily rate zar': 'Daily Rate ZAR',
  'daily rate': 'Daily Rate ZAR',
  'opening bal': 'Opening Bal',
  'opening balance': 'Opening Bal',
  'accrual rate': 'Accrual Rate',
  'less taken': 'Less Taken',
  'less forf / payouts': 'Less Forf / Payouts',
  'less forfeit': 'Less Forf / Payouts',
  'less forf': 'Less Forf / Payouts',
};

function canonicalHeader(header: string): string {
  const clean = header.replace(/^\uFEFF/, '').trim();
  return HEADER_ALIASES[clean.toLowerCase()] ?? clean;
}

function divisionIdFromLabelOrId(value: string): string {
  return normalizeDivisionId(value);
}

export interface CsvParseOptions {
  /** Employee IDs already in the ledger; rows colliding with them are rejected. */
  existingEmployeeIds?: Iterable<string>;
  maxRows?: number;
}

export interface CsvParseResult {
  rows: EmployeeInput[];
  errors: string[];
}

interface NumberFieldOptions {
  label: string;
  min: number;
  max: number;
  fallback?: number;
  required?: boolean;
}

function parseNumberField(
  raw: string | undefined,
  rowNo: number,
  errors: string[],
  { label, min, max, fallback, required }: NumberFieldOptions,
): number | null {
  const text = (raw ?? '').trim();
  if (text === '') {
    if (required) {
      errors.push(`Row ${rowNo}: ${label} is required.`);
      return null;
    }
    return fallback ?? 0;
  }
  const value = Number(text.replace(/\s/g, '').replace(',', '.'));
  if (!Number.isFinite(value)) {
    errors.push(`Row ${rowNo}: ${label} "${text}" is not a number.`);
    return null;
  }
  if (value < min || value > max) {
    errors.push(`Row ${rowNo}: ${label} ${value} is outside the accepted range (${min}–${max}).`);
    return null;
  }
  return value;
}

/** Parses a raw CSV string into EmployeeInput rows the ledger accepts. */
export function parseEmployeeCsv(csvText: string, options: CsvParseOptions = {}): CsvParseResult {
  const errors: string[] = [];
  const rows: EmployeeInput[] = [];
  const maxRows = options.maxRows ?? MAX_IMPORT_ROWS;
  const seenIds = new Set(
    Array.from(options.existingEmployeeIds ?? [], (id) => id.trim().toLowerCase()).filter(Boolean),
  );

  if (csvText.trim() === '') {
    return { rows, errors: ['The file is empty.'] };
  }

  const parsed = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: canonicalHeader,
  });

  for (const e of parsed.errors) {
    errors.push(`Row ${e.row != null ? e.row + 2 : '?'}: ${e.message}`);
  }

  const fields = parsed.meta.fields ?? [];
  const missing = ['Employee ID', 'Employee Name'].filter((h) => !fields.includes(h));
  if (missing.length > 0) {
    errors.push(`Missing required column(s): ${missing.join(', ')}.`);
    return { rows, errors };
  }

  parsed.data.forEach((raw, idx) => {
    const rowNo = idx + 2; // header is row 1
    if (idx >= maxRows) {
      if (idx === maxRows) {
        errors.push(`Row ${rowNo}: import limit of ${maxRows} rows reached — remaining rows were skipped.`);
      }
      return;
    }

    const employeeId = (raw['Employee ID'] ?? '').trim();
    const name = (raw['Employee Name'] ?? '').trim();
    if (employeeId === '' || name === '') {
      errors.push(`Row ${rowNo}: missing Employee ID or Employee Name — skipped.`);
      return;
    }
    const idKey = employeeId.toLowerCase();
    if (seenIds.has(idKey)) {
      errors.push(`Row ${rowNo}: duplicate Employee ID "${employeeId}" — skipped.`);
      return;
    }

    const dailyRateZar = parseNumberField(raw['Daily Rate ZAR'], rowNo, errors, {
      label: 'Daily Rate ZAR',
      min: 0,
      max: 1_000_000,
      required: true,
    });
    const openingBal = parseNumberField(raw['Opening Bal'], rowNo, errors, {
      label: 'Opening Bal',
      min: -3650,
      max: 3650,
    });
    const accrualRate = parseNumberField(raw['Accrual Rate'], rowNo, errors, {
      label: 'Accrual Rate',
      min: 0,
      max: 60,
      fallback: 24,
    });
    const lessTaken = parseNumberField(raw['Less Taken'], rowNo, errors, {
      label: 'Less Taken',
      min: 0,
      max: 3650,
    });
    const lessForfeit = parseNumberField(raw['Less Forf / Payouts'], rowNo, errors, {
      label: 'Less Forf / Payouts',
      min: 0,
      max: 3650,
    });
    const divisionId = divisionIdFromLabelOrId(raw['Cost Centre / Division'] ?? '');

    if (
      dailyRateZar == null ||
      openingBal == null ||
      accrualRate == null ||
      lessTaken == null ||
      lessForfeit == null
    ) {
      return;
    }

    const input: EmployeeInput = {
      employeeId,
      name,
      divisionId,
      dailyRateZar,
      openingBal,
      accrualRate,
      lessTaken,
      lessForfeit,
    };
    const validation = validateEmployeeInput(input);
    if (hasValidationErrors(validation)) {
      errors.push(`Row ${rowNo}: ${Object.values(validation).filter(Boolean).join(' ')}`);
      return;
    }

    seenIds.add(idKey);
    rows.push(input);
  });

  return { rows, errors };
}

/**
 * Neutralizes spreadsheet formula injection: Excel/Sheets execute cells that
 * begin with = + - @ (or a control character). Text cells only — numeric cells
 * must stay numeric so ZAR totals remain calculable.
 */
export function sanitizeCsvText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/** Serializes ledger rows (with computed fields) into a CSV string for one-click export. */
export function exportEmployeesToCsv(employees: Employee[]): string {
  const data = employees.map((e) => ({
    'Employee ID': sanitizeCsvText(e.employeeId),
    'Employee Name': sanitizeCsvText(e.name),
    'Cost Centre / Division': sanitizeCsvText(e.divisionId),
    'Daily Rate ZAR': e.dailyRateZar,
    'Opening Bal': e.openingBal,
    'Accrual Rate': e.accrualRate,
    'Less Taken': e.lessTaken,
    'Less Forf / Payouts': e.lessForfeit,
    'Closing Bal': e.closingBal,
    'Provisioning Liability ZAR': e.liabilityZar,
    'Liability Status': STATUS_LABEL_PLAIN[e.status],
  }));
  return Papa.unparse({ fields: [...HEADERS], data });
}

export function downloadCsv(filename: string, csvText: string): void {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Revoke on the next tick: some browsers cancel the download if the object
  // URL is revoked synchronously while the navigation is still queued.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
