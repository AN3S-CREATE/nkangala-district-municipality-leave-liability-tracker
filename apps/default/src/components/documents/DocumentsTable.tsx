import * as React from 'react';
import { FileText, Search, Clock, Shield, Target } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { PROJECTS } from '@/config/agents';
import { useProjectNodes } from '@/hooks/use-project-nodes';
import { getFieldNumber, getFieldValue } from '@/lib/genesis-data';
import { formatDateSafe } from '@/lib/date';

const STATUS_TONES: Record<string, string> = {
  draft: 'border-[hsl(var(--warning))]/30 text-[hsl(var(--warning))]',
  review: 'border-primary/30 text-primary',
  reviewed: 'border-[hsl(var(--success))]/30 text-[hsl(var(--success))]',
  final: 'border-[hsl(var(--success))]/30 text-[hsl(var(--success))]',
  archived: 'border-border text-muted-foreground',
};

function statusTone(status: string): string {
  const v = status.toLowerCase();
  if (v.includes('archiv')) return STATUS_TONES.archived!;
  if (v.includes('final')) return STATUS_TONES.final!;
  if (v.includes('reviewed')) return STATUS_TONES.reviewed!;
  if (v.includes('review')) return STATUS_TONES.review!;
  if (v.includes('draft')) return STATUS_TONES.draft!;
  return 'border-border text-muted-foreground';
}

function priorityTone(priority: string): string {
  const v = priority.toLowerCase();
  if (v.includes('critical') || v.includes('high')) return 'text-destructive';
  if (v.includes('medium')) return 'text-[hsl(var(--warning))]';
  if (v.includes('low')) return 'text-[hsl(var(--success))]';
  return 'text-muted-foreground';
}

const TYPE_ICONS: Record<string, React.ReactNode> = {
  Report: <FileText className="size-4" />,
  Policy: <Shield className="size-4" />,
  Contract: <FileText className="size-4" />,
  Proposal: <Target className="size-4" />,
  Manual: <FileText className="size-4" />,
  Memo: <FileText className="size-4" />,
};

const COLUMN_HEAD = 'px-4 py-3 text-left text-xs font-bold uppercase tracking-wider text-[hsl(var(--forest))]';

export function DocumentsTable() {
  const { nodes: docs, isLoading, error, retry } = useProjectNodes(PROJECTS.documents);
  const [search, setSearch] = React.useState('');

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q === '') return docs;
    return docs.filter((d) => {
      const title = (getFieldValue(d, 'text', '/text') ?? '').toLowerCase();
      const domain = (getFieldValue(d, 'Domain', '/attributes/@domn1') ?? '').toLowerCase();
      const owner = (getFieldValue(d, 'Owner', '/attributes/@owner') ?? '').toLowerCase();
      return title.includes(q) || domain.includes(q) || owner.includes(q);
    });
  }, [docs, search]);

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-16 text-center" role="alert">
        <div className="flex size-12 items-center justify-center rounded-full bg-destructive/10">
          <FileText className="size-6 text-destructive" />
        </div>
        <p className="text-sm font-medium">Could not load documents</p>
        <p className="max-w-sm text-xs text-muted-foreground">{error}</p>
        <Button variant="outline" size="sm" onClick={retry}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search documents..."
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search documents"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-muted">
            <FileText className="size-6 text-muted-foreground" />
          </div>
          <p className="text-sm font-medium">No documents found</p>
          <p className="text-xs text-muted-foreground">
            {search ? 'Try adjusting your search terms' : 'Documents will appear here once they are registered in the workspace.'}
          </p>
        </div>
      ) : (
        <div className="rounded-lg border">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b bg-muted/60">
                  <th className={COLUMN_HEAD}>Document</th>
                  <th className={COLUMN_HEAD}>Status</th>
                  <th className={COLUMN_HEAD}>Domain</th>
                  <th className={COLUMN_HEAD}>Priority</th>
                  <th className={COLUMN_HEAD}>Version</th>
                  <th className={COLUMN_HEAD}>Health</th>
                  <th className={COLUMN_HEAD}>Last Reviewed</th>
                  <th className={COLUMN_HEAD}>Owner</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((doc) => {
                  const title = getFieldValue(doc, '/text', 'text') ?? 'Untitled';
                  const status = getFieldValue(doc, '/attributes/@st4us', 'Status') ?? '—';
                  const domain = getFieldValue(doc, '/attributes/@domn1', 'Domain') ?? '—';
                  const priority = getFieldValue(doc, '/attributes/@prio9', 'Priority') ?? '—';
                  const version = getFieldValue(doc, '/attributes/@versn', 'Version') ?? '—';
                  const score = getFieldNumber(doc, '/attributes/@compl', 'Completeness Score') ?? 0;
                  const lastReview = getFieldValue(doc, '/attributes/@lstrv', 'Last Reviewed');
                  const owner = getFieldValue(doc, '/attributes/@owner', 'Owner') ?? '—';
                  const docType = getFieldValue(doc, '/attributes/@docty', 'Document Type') ?? 'Document';

                  const scoreTone =
                    score >= 80
                      ? 'text-[hsl(var(--success))]'
                      : score >= 60
                        ? 'text-[hsl(var(--warning))]'
                        : 'text-destructive';

                  return (
                    <tr key={doc.id} className="border-b transition-colors last:border-0 hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex size-8 items-center justify-center rounded-md bg-muted">
                            {TYPE_ICONS[docType] ?? <FileText className="size-4 text-muted-foreground" />}
                          </div>
                          <div className="min-w-0">
                            <p className="max-w-[220px] truncate text-sm font-medium">{title}</p>
                            <p className="text-xs text-muted-foreground">{docType}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline" className={cn('text-xs', statusTone(status))}>
                          {status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-sm">{domain}</td>
                      <td className="px-4 py-3">
                        <span className={cn('text-xs font-medium', priorityTone(priority))}>{priority}</span>
                      </td>
                      <td className="px-4 py-3 text-sm tabular-nums">{version}</td>
                      <td className="px-4 py-3">
                        <span className={cn('text-sm font-semibold tabular-nums', scoreTone)}>{score}%</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                          <Clock className="size-3" />
                          {formatDateSafe(lastReview)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm">{owner}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        {filtered.length} document{filtered.length !== 1 ? 's' : ''}
        {search && ` matching "${search}"`}
      </p>
    </div>
  );
}
