import { useEffect, useState, type FormEvent } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DIVISIONS } from '@/config/projects';
import type { Employee, EmployeeInput, EmployeeValidationErrors } from '@/lib/leaveLogic';
import {
  assessEmployee,
  formatZAR,
  hasValidationErrors,
  recomputeEmployee,
  statusLabel,
  validateEmployeeInput,
} from '@/lib/leaveLogic';
import { AlertTriangle } from 'lucide-react';

const emptyForm: EmployeeInput = {
  employeeId: '',
  name: '',
  divisionId: DIVISIONS[0]!.id,
  dailyRateZar: 0,
  openingBal: 0,
  accrualRate: 24,
  lessTaken: 0,
  lessForfeit: 0,
};

type FieldKey = keyof EmployeeValidationErrors;

function NumberField({
  id,
  label,
  value,
  onChange,
  error,
  min,
  max,
  step = '0.5',
}: {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
  error?: string;
  min?: number;
  max?: number;
  step?: string;
}) {
  const errorId = `${id}-error`;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
        aria-invalid={error != null}
        aria-describedby={error != null ? errorId : undefined}
      />
      {error != null && (
        <p id={errorId} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function EmployeeFormDialog({
  open,
  onOpenChange,
  editing,
  onSubmit,
  isSubmitting,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: Employee | null;
  onSubmit: (input: EmployeeInput) => Promise<void>;
  isSubmitting: boolean;
}) {
  const [form, setForm] = useState<EmployeeInput>(emptyForm);
  const [touched, setTouched] = useState<Set<FieldKey>>(new Set());
  const [attempted, setAttempted] = useState(false);

  useEffect(() => {
    if (editing) {
      setForm({
        employeeId: editing.employeeId,
        name: editing.name,
        divisionId: editing.divisionId,
        dailyRateZar: editing.dailyRateZar,
        openingBal: editing.openingBal,
        accrualRate: editing.accrualRate,
        lessTaken: editing.lessTaken,
        lessForfeit: editing.lessForfeit,
      });
    } else {
      setForm(emptyForm);
    }
    setTouched(new Set());
    setAttempted(false);
  }, [editing, open]);

  const errors = validateEmployeeInput(form);
  const isValid = !hasValidationErrors(errors);
  const preview = recomputeEmployee(form);
  const warnings = assessEmployee({ ...form, closingBal: preview.closingBal });

  const showError = (key: FieldKey): string | undefined =>
    attempted || touched.has(key) ? errors[key] : undefined;

  const markTouched = (key: FieldKey) =>
    setTouched((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAttempted(true);
    if (!isValid || isSubmitting) return;
    try {
      await onSubmit(form);
      onOpenChange(false);
    } catch {
      // The parent has already surfaced a user-facing toast; keep the dialog
      // open so the entered data is not lost.
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={handleSubmit} noValidate>
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Employee' : 'Add Employee'}</DialogTitle>
            <DialogDescription>
              All liability figures are calculated automatically in ZAR.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-3 py-4">
            <div className="space-y-1.5">
              <Label htmlFor="employeeId">Employee ID</Label>
              <Input
                id="employeeId"
                value={form.employeeId}
                onChange={(e) => setForm((f) => ({ ...f, employeeId: e.target.value }))}
                onBlur={() => markTouched('employeeId')}
                placeholder="EMP-016"
                maxLength={64}
                aria-invalid={showError('employeeId') != null}
                aria-describedby={showError('employeeId') ? 'employeeId-error' : undefined}
                required
              />
              {showError('employeeId') && (
                <p id="employeeId-error" className="text-xs text-destructive">
                  {showError('employeeId')}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="name">Employee Name</Label>
              <Input
                id="name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                onBlur={() => markTouched('name')}
                placeholder="Full name"
                maxLength={200}
                aria-invalid={showError('name') != null}
                aria-describedby={showError('name') ? 'name-error' : undefined}
                required
              />
              {showError('name') && (
                <p id="name-error" className="text-xs text-destructive">
                  {showError('name')}
                </p>
              )}
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="division">Cost Centre / Division</Label>
              <Select
                value={form.divisionId}
                onValueChange={(v) => {
                  setForm((f) => ({ ...f, divisionId: v }));
                  markTouched('divisionId');
                }}
              >
                <SelectTrigger id="division" className="w-full" aria-invalid={showError('divisionId') != null}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DIVISIONS.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {showError('divisionId') && (
                <p className="text-xs text-destructive">{showError('divisionId')}</p>
              )}
            </div>

            <NumberField
              id="dailyRate"
              label="Daily Rate (ZAR)"
              value={form.dailyRateZar}
              onChange={(v) => setForm((f) => ({ ...f, dailyRateZar: v }))}
              error={showError('dailyRateZar')}
              min={0}
              max={1_000_000}
              step="0.01"
            />
            <NumberField
              id="openingBal"
              label="Opening Bal (days)"
              value={form.openingBal}
              onChange={(v) => setForm((f) => ({ ...f, openingBal: v }))}
              error={showError('openingBal')}
              min={-3650}
              max={3650}
            />
            <NumberField
              id="accrualRate"
              label="Accrual Rate (days/yr)"
              value={form.accrualRate}
              onChange={(v) => setForm((f) => ({ ...f, accrualRate: v }))}
              error={showError('accrualRate')}
              min={0}
              max={60}
            />
            <NumberField
              id="lessTaken"
              label="Less Taken (days)"
              value={form.lessTaken}
              onChange={(v) => setForm((f) => ({ ...f, lessTaken: v }))}
              error={showError('lessTaken')}
              min={0}
              max={3650}
            />
            <NumberField
              id="lessForfeit"
              label="Less Forf / Payouts (days)"
              value={form.lessForfeit}
              onChange={(v) => setForm((f) => ({ ...f, lessForfeit: v }))}
              error={showError('lessForfeit')}
              min={0}
              max={3650}
            />
          </div>

          <div className="mb-4 rounded-lg border bg-muted/40 p-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Closing Bal</span>
              <span className="font-medium">{preview.closingBal.toFixed(1)} days</span>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="text-muted-foreground">Provisioning Liability</span>
              <span className="font-semibold">{formatZAR(preview.liabilityZar)}</span>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="text-muted-foreground">Status</span>
              <span className="font-medium">{statusLabel(preview.status)}</span>
            </div>
            {warnings.length > 0 && (
              <ul className="mt-2 space-y-1 border-t pt-2 text-xs text-[hsl(var(--warning))]">
                {warnings.map((w) => (
                  <li key={w} className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                    {w}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="bg-[hsl(var(--forest))] font-bold text-[hsl(var(--forest-foreground))] hover:bg-[hsl(var(--forest-dark))]"
            >
              {isSubmitting ? 'Saving…' : editing ? 'Save Changes' : 'Add Employee'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
