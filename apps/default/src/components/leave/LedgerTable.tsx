import * as React from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { AlertTriangle, Building2, ChevronLeft, ChevronRight, Pencil, Search, Trash2 } from 'lucide-react';
import {
  divisionLabel,
  formatDays,
  formatZAR,
  statusLabel,
  type Employee,
} from '@/lib/leaveLogic';

const PAGE_SIZES = [25, 50, 100] as const;
type SortKey = 'liability-desc' | 'liability-asc' | 'name-asc' | 'id-asc';

const SORT_LABELS: Record<SortKey, string> = {
  'liability-desc': 'Liability: high → low',
  'liability-asc': 'Liability: low → high',
  'name-asc': 'Name: A → Z',
  'id-asc': 'Employee ID: A → Z',
};

function compare(a: Employee, b: Employee, sort: SortKey): number {
  switch (sort) {
    case 'liability-asc':
      return a.liabilityZar - b.liabilityZar;
    case 'name-asc':
      return a.name.localeCompare(b.name);
    case 'id-asc':
      return a.employeeId.localeCompare(b.employeeId);
    case 'liability-desc':
    default:
      return b.liabilityZar - a.liabilityZar;
  }
}

const HEAD = 'font-bold text-[hsl(var(--forest))]';

export function LedgerTable({
  employees,
  isLoading,
  onEdit,
  onDelete,
}: {
  employees: Employee[];
  isLoading: boolean;
  onEdit: (e: Employee) => void;
  onDelete: (e: Employee) => void;
}) {
  const [search, setSearch] = React.useState('');
  const [sort, setSort] = React.useState<SortKey>('liability-desc');
  const [pageSize, setPageSize] = React.useState<number>(PAGE_SIZES[0]);
  const [page, setPage] = React.useState(0);

  const deferredSearch = React.useDeferredValue(search);

  const filtered = React.useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const rows =
      q === ''
        ? [...employees]
        : employees.filter((e) => {
            const haystack = `${e.employeeId} ${e.name} ${divisionLabel(e.divisionId)}`.toLowerCase();
            return haystack.includes(q);
          });
    return rows.sort((a, b) => compare(a, b, sort));
  }, [employees, deferredSearch, sort]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const firstShown = filtered.length === 0 ? 0 : safePage * pageSize + 1;
  const lastShown = Math.min(filtered.length, (safePage + 1) * pageSize);

  if (isLoading && employees.length === 0) {
    return (
      <div className="space-y-2 rounded-lg border bg-card p-4 shadow-sm">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  }

  if (employees.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed bg-card p-12 shadow-sm">
        <div className="flex size-12 items-center justify-center rounded-full bg-muted">
          <Building2 className="size-6 text-muted-foreground" />
        </div>
        <p className="font-bold text-muted-foreground">No employees in the ledger yet.</p>
        <p className="text-sm text-muted-foreground">Add an employee or import a CSV to get started.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by name, ID or division..."
            aria-label="Search employees"
            className="pl-9"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="sr-only">Sort employees</span>
          <select
            className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as SortKey);
              setPage(0);
            }}
            aria-label="Sort employees"
          >
            {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
              <option key={key} value={key}>
                {SORT_LABELS[key]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="sr-only">Rows per page</span>
          <select
            className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(0);
            }}
            aria-label="Rows per page"
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size} / page
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/60 hover:bg-muted/60">
              <TableHead className={HEAD}>Employee ID</TableHead>
              <TableHead className={HEAD}>Name</TableHead>
              <TableHead className={HEAD}>Division</TableHead>
              <TableHead className={`${HEAD} text-right`}>Daily Rate</TableHead>
              <TableHead className={`${HEAD} text-right`}>Opening</TableHead>
              <TableHead className={`${HEAD} text-right`}>Accrual</TableHead>
              <TableHead className={`${HEAD} text-right`}>Taken</TableHead>
              <TableHead className={`${HEAD} text-right`}>Forf/Payout</TableHead>
              <TableHead className={`${HEAD} text-right`}>Closing Bal</TableHead>
              <TableHead className={`${HEAD} text-right`}>Liability (ZAR)</TableHead>
              <TableHead className={HEAD}>Status</TableHead>
              <TableHead className={`${HEAD} text-right`}>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageRows.map((e, idx) => (
              <TableRow
                key={e.id}
                className={`transition-colors hover:bg-[hsl(var(--gold))]/5 ${
                  idx % 2 === 0 ? 'bg-card' : 'bg-muted/30'
                }`}
              >
                <TableCell className="font-mono text-xs font-medium">{e.employeeId}</TableCell>
                <TableCell className="font-bold">
                  <span className="flex items-center gap-1.5">
                    {e.name}
                    {e.issues.length > 0 && (
                      <AlertTriangle
                        className="size-3.5 shrink-0 text-[hsl(var(--warning))]"
                        aria-label={`${e.issues.length} data-quality warning(s)`}
                      >
                        <title>{e.issues.join(' ')}</title>
                      </AlertTriangle>
                    )}
                  </span>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{divisionLabel(e.divisionId)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatZAR(e.dailyRateZar)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatDays(e.openingBal)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatDays(e.accrualRate)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatDays(e.lessTaken)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatDays(e.lessForfeit)}</TableCell>
                <TableCell className="text-right font-bold tabular-nums">{formatDays(e.closingBal)}</TableCell>
                <TableCell
                  className={`text-right font-extrabold tabular-nums ${
                    e.status === 'crit' ? 'text-destructive' : ''
                  }`}
                >
                  {formatZAR(e.liabilityZar)}
                </TableCell>
                <TableCell>
                  <Badge
                    variant={e.status === 'crit' ? 'destructive' : 'secondary'}
                    className={
                      e.status === 'opt'
                        ? 'border-[hsl(var(--success))]/30 bg-[hsl(var(--success))]/10 font-semibold text-[hsl(var(--success))] hover:bg-[hsl(var(--success))]/10'
                        : 'font-semibold'
                    }
                  >
                    {statusLabel(e.status)}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8 hover:bg-[hsl(var(--gold))]/15 hover:text-[hsl(var(--forest))]"
                      onClick={() => onEdit(e)}
                      aria-label={`Edit ${e.name}`}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => onDelete(e)}
                      aria-label={`Remove ${e.name}`}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {pageRows.length === 0 && (
          <p className="p-8 text-center text-sm text-muted-foreground">No employees match this search.</p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Showing {firstShown}–{lastShown} of {filtered.length}
          {filtered.length !== employees.length ? ` (filtered from ${employees.length})` : ''}
        </span>
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            onClick={() => setPage(Math.max(0, safePage - 1))}
            disabled={safePage === 0}
            aria-label="Previous page"
          >
            <ChevronLeft className="size-3.5" />
            Prev
          </Button>
          <span className="px-2 tabular-nums">
            {safePage + 1} / {pageCount}
          </span>
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            onClick={() => setPage(Math.min(pageCount - 1, safePage + 1))}
            disabled={safePage >= pageCount - 1}
            aria-label="Next page"
          >
            Next
            <ChevronRight className="size-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
