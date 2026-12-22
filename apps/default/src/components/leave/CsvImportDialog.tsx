import { useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { parseEmployeeCsv, type CsvParseResult } from '@/lib/csv';
import type { EmployeeInput } from '@/lib/leaveLogic';
import type { BulkImportResult } from '@/store/useLedgerStore';
import { UploadCloud, FileWarning, CheckCircle2 } from 'lucide-react';

const MAX_FILE_BYTES = 5 * 1024 * 1024;

export function CsvImportDialog({
  open,
  onOpenChange,
  onImport,
  existingEmployeeIds = [],
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImport: (rows: EmployeeInput[]) => Promise<BulkImportResult>;
  existingEmployeeIds?: string[];
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [parseResult, setParseResult] = useState<CsvParseResult | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<BulkImportResult | null>(null);

  const reset = () => {
    setParseResult(null);
    setFileName(null);
    setFileError(null);
    setImportResult(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFile = async (file: File) => {
    setImportResult(null);
    setFileError(null);
    setParseResult(null);
    if (file.size > MAX_FILE_BYTES) {
      setFileName(file.name);
      setFileError(`File is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Maximum is 5 MB.`);
      return;
    }
    setIsReading(true);
    try {
      const text = await file.text();
      setFileName(file.name);
      setParseResult(parseEmployeeCsv(text, { existingEmployeeIds }));
    } catch {
      setFileName(file.name);
      setFileError('The file could not be read. Check that it is a valid CSV file.');
    } finally {
      setIsReading(false);
    }
  };

  const handleImport = async () => {
    if (!parseResult || parseResult.rows.length === 0) return;
    setIsImporting(true);
    const result = await onImport(parseResult.rows);
    // A rejected (in-flight-guard) result did no work — leave any previous
    // importResult as-is instead of overwriting it with a misleading "0 imported".
    if (!result.rejected) {
      setImportResult(result);
    }
    setIsImporting(false);
  };

  const handleClose = (next: boolean) => {
    if (!next) reset();
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Import Employees from CSV</DialogTitle>
          <DialogDescription>
            Columns: Employee ID, Employee Name, Cost Centre / Division, Daily Rate ZAR, Opening
            Bal, Accrual Rate, Less Taken, Less Forf / Payouts. Maximum 5 MB / 5,000 rows.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFile(file);
          }}
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isReading}
          className="flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border p-8 text-center transition-colors hover:border-primary hover:bg-muted/40 disabled:opacity-60"
        >
          <UploadCloud className="size-8 text-muted-foreground" />
          <span className="text-sm font-medium">
            {isReading ? 'Reading file…' : fileName ?? 'Click to choose a CSV file'}
          </span>
          <span className="text-xs text-muted-foreground">Frictionless bulk ingestion</span>
        </button>

        {fileError && (
          <p role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
            <FileWarning className="mt-0.5 size-3.5 shrink-0" />
            {fileError}
          </p>
        )}

        {parseResult && (
          <div className="max-h-48 space-y-2 overflow-y-auto rounded-lg border bg-muted/30 p-3 text-sm">
            <div className="flex items-center gap-2 font-medium text-[hsl(var(--success))]">
              <CheckCircle2 className="size-4" />
              {parseResult.rows.length} row(s) ready to import
            </div>
            {parseResult.errors.length > 0 && (
              <div className="space-y-1">
                {parseResult.errors.map((err, i) => (
                  <div key={i} className="flex items-start gap-2 text-xs text-[hsl(var(--warning))]">
                    <FileWarning className="mt-0.5 size-3.5 shrink-0" />
                    <span>{err}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {importResult && (
          <div className="space-y-1 rounded-lg border bg-muted/30 p-3 text-sm">
            <p>
              Imported <strong>{importResult.succeeded}</strong> employee(s)
              {importResult.failed > 0 ? `, ${importResult.failed} failed` : ''}.
            </p>
            {importResult.errors.length > 0 && (
              <ul className="max-h-32 space-y-1 overflow-y-auto text-xs text-[hsl(var(--warning))]">
                {importResult.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => handleClose(false)}>
            Close
          </Button>
          <Button
            type="button"
            disabled={!parseResult || parseResult.rows.length === 0 || isImporting || isReading}
            onClick={() => void handleImport()}
            className="bg-[hsl(var(--forest))] font-bold text-[hsl(var(--forest-foreground))] hover:bg-[hsl(var(--forest-dark))]"
          >
            {isImporting ? 'Importing…' : `Import ${parseResult?.rows.length ?? 0} Row(s)`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
