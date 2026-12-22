import {
  getNodes,
  createNode,
  updateNode,
  deleteNode,
  getFieldValue,
  getFieldNumber,
  type GenesisNode,
} from '@/lib/genesis-data';
import { LEDGER_PROJECT_ID } from '@/config/projects';
import {
  assessEmployee,
  EmployeeValidationError,
  hasValidationErrors,
  normalizeDivisionId,
  recomputeEmployee,
  roundToCents,
  validateEmployeeInput,
  type Employee,
  type EmployeeInput,
} from '@/lib/leaveLogic';

/**
 * Every field is read through BOTH its display name and its stable field path.
 * The gateway only emits the display-name key when the name is unique, so the
 * path is the guaranteed key (see docs/01_data_layer.md).
 */
const FIELD = {
  employeeId: ['Employee ID', '/attributes/@e1d02'],
  name: ['Employee Name', '/attributes/@nam3x'],
  division: ['Cost Centre / Division', '/attributes/@ccd9k'],
  dailyRate: ['Daily Rate ZAR', '/attributes/@rat7q'],
  openingBal: ['Opening Bal', '/attributes/@opn4w'],
  accrualRate: ['Accrual Rate', '/attributes/@acr8z'],
  lessTaken: ['Less Taken', '/attributes/@tkn2m'],
  lessForfeit: ['Less Forf / Payouts', '/attributes/@frf5p'],
  closingBal: ['Closing Bal', '/attributes/@cls6v'],
  liability: ['Provisioning Liability ZAR', '/attributes/@prv1j'],
  status: ['Liability Status', '/attributes/@sts9h'],
  ownerId: ['Owner ID', '/attributes/@ownr1'],
} as const;

function normalizeStatus(raw: string | null): 'crit' | 'opt' | null {
  if (raw == null) return null;
  const v = raw.toLowerCase();
  if (v.includes('crit')) return 'crit';
  if (v.includes('opt')) return 'opt';
  return null;
}

function differs(a: number | null, b: number, tolerance = 0.01): boolean {
  return a != null && Math.abs(a - b) > tolerance;
}

export function nodeToEmployee(node: GenesisNode): Employee {
  const employeeId = getFieldValue(node, ...FIELD.employeeId) ?? '';
  const name = getFieldValue(node, ...FIELD.name) ?? '';
  const divisionId = normalizeDivisionId(getFieldValue(node, ...FIELD.division) ?? '');
  const dailyRateZar = getFieldNumber(node, ...FIELD.dailyRate) ?? 0;
  const openingBal = getFieldNumber(node, ...FIELD.openingBal) ?? 0;
  const accrualRate = getFieldNumber(node, ...FIELD.accrualRate) ?? 0;
  const lessTaken = getFieldNumber(node, ...FIELD.lessTaken) ?? 0;
  const lessForfeit = getFieldNumber(node, ...FIELD.lessForfeit) ?? 0;

  const storedClosingBal = getFieldNumber(node, ...FIELD.closingBal);
  const storedLiability = getFieldNumber(node, ...FIELD.liability);
  const storedStatus = normalizeStatus(getFieldValue(node, ...FIELD.status));

  // Recompute from the source figures instead of trusting stored derived
  // values: a manual edit in Taskade (or a partial write) can leave them stale.
  const derived = recomputeEmployee({
    openingBal,
    accrualRate,
    lessTaken,
    lessForfeit,
    dailyRateZar,
  });

  const issues = assessEmployee({
    dailyRateZar,
    openingBal,
    accrualRate,
    lessTaken,
    lessForfeit,
    closingBal: derived.closingBal,
  });
  if (differs(storedClosingBal, derived.closingBal)) {
    issues.push(
      `Stored closing balance (${storedClosingBal}) differs from the computed value (${derived.closingBal}).`,
    );
  }
  if (differs(storedLiability, derived.liabilityZar)) {
    issues.push(
      `Stored liability (${storedLiability}) differs from the computed value (${derived.liabilityZar}).`,
    );
  }
  if (storedStatus != null && storedStatus !== derived.status) {
    issues.push(`Stored status (${storedStatus}) differs from the computed status (${derived.status}).`);
  }
  if (employeeId.trim() === '') issues.push('Employee ID is missing.');
  if (name.trim() === '') issues.push('Employee name is missing.');

  return {
    id: node.id,
    employeeId,
    name,
    divisionId,
    dailyRateZar,
    openingBal,
    accrualRate,
    lessTaken,
    lessForfeit,
    closingBal: derived.closingBal,
    liabilityZar: derived.liabilityZar,
    status: derived.status,
    issues,
  };
}

export async function fetchEmployees(): Promise<Employee[]> {
  const nodes = await getNodes(LEDGER_PROJECT_ID);
  return nodes.map(nodeToEmployee);
}

/** Normalizes + validates an input, returning the record written to the ledger. */
function toFieldRecord(input: EmployeeInput, ownerId?: string): Record<string, string> {
  const normalized: EmployeeInput = {
    employeeId: input.employeeId.trim(),
    name: input.name.trim(),
    divisionId: input.divisionId.trim(),
    dailyRateZar: roundToCents(input.dailyRateZar),
    openingBal: input.openingBal,
    accrualRate: input.accrualRate,
    lessTaken: input.lessTaken,
    lessForfeit: input.lessForfeit,
  };

  const errors = validateEmployeeInput(normalized);
  if (hasValidationErrors(errors)) throw new EmployeeValidationError(errors);

  const derived = recomputeEmployee(normalized);
  const record: Record<string, string> = {
    [FIELD.employeeId[0]]: normalized.employeeId,
    [FIELD.name[0]]: normalized.name,
    [FIELD.division[0]]: normalized.divisionId,
    [FIELD.dailyRate[0]]: String(normalized.dailyRateZar),
    [FIELD.openingBal[0]]: String(normalized.openingBal),
    [FIELD.accrualRate[0]]: String(normalized.accrualRate),
    [FIELD.lessTaken[0]]: String(normalized.lessTaken),
    [FIELD.lessForfeit[0]]: String(normalized.lessForfeit),
    [FIELD.closingBal[0]]: String(derived.closingBal),
    [FIELD.liability[0]]: String(derived.liabilityZar),
    [FIELD.status[0]]: derived.status,
  };
  const owner = ownerId?.trim();
  if (owner) {
    record[FIELD.ownerId[0]] = owner;
  }
  return record;
}

export async function addEmployee(input: EmployeeInput, ownerId?: string): Promise<void> {
  const fields = toFieldRecord(input, ownerId);
  await createNode(LEDGER_PROJECT_ID, {
    ...fields,
    '/text': `${fields[FIELD.employeeId[0]]} — ${fields[FIELD.name[0]]}`,
  });
}

export async function editEmployee(nodeId: string, input: EmployeeInput, ownerId?: string): Promise<void> {
  const fields = toFieldRecord(input, ownerId);
  await updateNode(LEDGER_PROJECT_ID, nodeId, {
    ...fields,
    '/text': `${fields[FIELD.employeeId[0]]} — ${fields[FIELD.name[0]]}`,
  });
}

export async function removeEmployee(nodeId: string): Promise<void> {
  await deleteNode(LEDGER_PROJECT_ID, nodeId);
}
