import { describe, expect, it } from 'vitest';
import Papa from 'papaparse';
import {
  MAX_IMPORT_ROWS,
  exportEmployeesToCsv,
  parseEmployeeCsv,
  sanitizeCsvText,
} from '@/lib/csv';
import type { Employee } from '@/lib/leaveLogic';

const HEADER =
  'Employee ID,Employee Name,Cost Centre / Division,Daily Rate ZAR,Opening Bal,Accrual Rate,Less Taken,Less Forf / Payouts';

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

describe('parseEmployeeCsv', () => {
  it('parses a valid file and resolves a division label to its id', () => {
    const csv = `${HEADER}\nEMP-001,Thabo Mokoena,Corporate Services,250.50,10,24,4,0`;
    const result = parseEmployeeCsv(csv);
    expect(result.errors).toEqual([]);
    expect(result.rows).toEqual([
      {
        employeeId: 'EMP-001',
        name: 'Thabo Mokoena',
        divisionId: 'cds',
        dailyRateZar: 250.5,
        openingBal: 10,
        accrualRate: 24,
        lessTaken: 4,
        lessForfeit: 0,
      },
    ]);
  });

  it('accepts a division id and header aliases', () => {
    const csv = 'Emp ID,Name,Division,Daily Rate,Opening Balance\nE-9,Someone,bts,10,2';
    const result = parseEmployeeCsv(csv);
    expect(result.errors).toEqual([]);
    expect(result.rows[0]?.divisionId).toBe('bts');
    expect(result.rows[0]?.dailyRateZar).toBe(10);
    expect(result.rows[0]?.openingBal).toBe(2);
  });

  it('tolerates a UTF-8 BOM on the first header', () => {
    const csv = `\uFEFF${HEADER}\nEMP-001,Someone,cds,100,0,24,0,0`;
    expect(parseEmployeeCsv(csv).rows).toHaveLength(1);
  });

  it('rejects an empty file', () => {
    expect(parseEmployeeCsv('   ').errors[0]).toContain('empty');
  });

  it('rejects files missing required columns', () => {
    const result = parseEmployeeCsv('Employee ID,Opening Bal\nEMP-1,10');
    expect(result.rows).toEqual([]);
    expect(result.errors.join(' ')).toContain('Missing required column');
  });

  it('skips rows without an id or name but keeps valid rows', () => {
    const csv = `${HEADER}\n,No Id,cds,100,0,24,0,0\nEMP-2,,cds,100,0,24,0,0\nEMP-3,Good,cds,100,0,24,0,0`;
    const result = parseEmployeeCsv(csv);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.employeeId).toBe('EMP-3');
    expect(result.errors).toHaveLength(2);
  });

  it('rejects rows with non-numeric or negative figures', () => {
    const csv = `${HEADER}\nEMP-1,Bad Rate,cds,abc,0,24,0,0\nEMP-2,Negative,cds,-5,0,24,0,0`;
    const result = parseEmployeeCsv(csv);
    expect(result.rows).toHaveLength(0);
    expect(result.errors.join(' ')).toContain('not a number');
    expect(result.errors.join(' ')).toContain('outside the accepted range');
  });

  it('requires a daily rate but defaults a blank accrual rate to 24', () => {
    const csv = `${HEADER}\nEMP-1,No Rate,cds,,0,,0,0`;
    const result = parseEmployeeCsv(csv);
    expect(result.rows).toHaveLength(0);
    expect(result.errors.join(' ')).toContain('Daily Rate ZAR is required');
  });

  it('defaults a blank accrual rate to 24 days', () => {
    const csv = `${HEADER}\nEMP-1,Someone,cds,100,0,,0,0`;
    const result = parseEmployeeCsv(csv);
    expect(result.rows[0]?.accrualRate).toBe(24);
  });

  it('rejects duplicates inside the file', () => {
    const csv = `${HEADER}\nEMP-1,First,cds,100,0,24,0,0\nemp-1,Second,cds,100,0,24,0,0`;
    const result = parseEmployeeCsv(csv);
    expect(result.rows).toHaveLength(1);
    expect(result.errors.join(' ')).toContain('duplicate Employee ID');
  });

  it('rejects duplicates against ids already in the ledger', () => {
    const csv = `${HEADER}\nEMP-1,Someone,cds,100,0,24,0,0`;
    const result = parseEmployeeCsv(csv, { existingEmployeeIds: ['emp-1'] });
    expect(result.rows).toHaveLength(0);
    expect(result.errors.join(' ')).toContain('duplicate Employee ID');
  });

  it('caps the number of imported rows', () => {
    const csv = `${HEADER}\nEMP-1,A,cds,100,0,24,0,0\nEMP-2,B,cds,100,0,24,0,0`;
    const result = parseEmployeeCsv(csv, { maxRows: 1 });
    expect(result.rows).toHaveLength(1);
    expect(result.errors.join(' ')).toContain('import limit');
  });

  it('exposes a sane default cap', () => {
    expect(MAX_IMPORT_ROWS).toBeGreaterThan(0);
  });
});

describe('sanitizeCsvText', () => {
  it('prefixes formula-injection payloads with a quote', () => {
    expect(sanitizeCsvText('=HYPERLINK("http://evil")')).toBe('\'=HYPERLINK("http://evil")');
    expect(sanitizeCsvText('+1')).toBe("'+1");
    expect(sanitizeCsvText('-1')).toBe("'-1");
    expect(sanitizeCsvText('@SUM(A1)')).toBe("'@SUM(A1)");
  });

  it('leaves ordinary text untouched', () => {
    expect(sanitizeCsvText('Emp-001')).toBe('Emp-001');
    expect(sanitizeCsvText('Thabo Mokoena')).toBe('Thabo Mokoena');
  });
});

describe('exportEmployeesToCsv', () => {
  it('writes the full header, plain status labels and computed values', () => {
    const csv = exportEmployeesToCsv([employee()]);
    const parsed = Papa.parse<Record<string, string>>(csv, { header: true });
    expect(parsed.meta.fields).toContain('Provisioning Liability ZAR');
    expect(parsed.data[0]?.['Liability Status']).toBe('Optimal');
    expect(parsed.data[0]?.['Provisioning Liability ZAR']).toBe('3000');
  });

  it('neutralizes formula injection in text fields but keeps numbers numeric', () => {
    const csv = exportEmployeesToCsv([
      employee({ name: '=HYPERLINK("http://evil")', openingBal: -2 }),
    ]);
    const parsed = Papa.parse<Record<string, string>>(csv, { header: true });
    expect(parsed.data[0]?.['Employee Name']).toBe('\'=HYPERLINK("http://evil")');
    expect(parsed.data[0]?.['Opening Bal']).toBe('-2');
  });

  it('round-trips commas and quotes through proper CSV escaping', () => {
    const csv = exportEmployeesToCsv([employee({ name: 'Mokoena, Thabo "T"', divisionId: 'cds' })]);
    const parsed = Papa.parse<Record<string, string>>(csv, { header: true });
    expect(parsed.data[0]?.['Employee Name']).toBe('Mokoena, Thabo "T"');
  });
});
