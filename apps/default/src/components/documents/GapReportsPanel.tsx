import * as React from 'react';
import { AlertTriangle, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { PROJECTS } from '@/config/agents';
import { useProjectNodes } from '@/hooks/use-project-nodes';
import { getFieldValue } from '@/lib/genesis-data';

function severityTone(severity: string): string {
  const v = severity.toLowerCase();
  if (v.includes('critical')) return 'text-destructive';
  if (v.includes('high')) return 'text-[hsl(var(--warning))]';
  if (v.includes('medium')) return 'text-[hsl(var(--warning))]';
  return 'text-[hsl(var(--success))]';
}

function severityBadge(severity: string): string {
  const v = severity.toLowerCase();
  if (v.includes('critical') || v.includes('high')) return 'border-destructive/30 bg-destructive/10 text-destructive';
  if (v.includes('medium')) return 'border-[hsl(var(--warning))]/30 bg-[hsl(var(--warning))]/10 text-[hsl(var(--warning))]';
  return 'border-[hsl(var(--success))]/30 bg-[hsl(var(--success))]/10 text-[hsl(var(--success))]';
}

function statusTone(status: string): string {
  const v = status.toLowerCase();
  if (v.includes('open')) return 'text-destructive';
  if (v.includes('progress')) return 'text-primary';
  if (v.includes('resolved')) return 'text-[hsl(var(--success))]';
  return 'text-muted-foreground';
}

export function GapReportsPanel() {
  const { nodes: gaps, isLoading, error, retry } = useProjectNodes(PROJECTS.gapReports);
  const [search, setSearch] = React.useState('');

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q === '') return gaps;
    return gaps.filter((g) => {
      const title = (getFieldValue(g, 'text', '/text') ?? '').toLowerCase();
      const doc = (getFieldValue(g, 'Document', '/attributes/@doc') ?? '').toLowerCase();
      return title.includes(q) || doc.includes(q);
    });
  }, [gaps, search]);

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-16 text-center" role="alert">
        <AlertTriangle className="size-8 text-destructive" />
        <p className="text-sm font-medium">Could not load gap reports</p>
        <p className="max-w-sm text-xs text-muted-foreground">{error}</p>
        <Button variant="outline" size="sm" onClick={retry}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search gaps..."
          aria-label="Search gap reports"
          className="border-2 pl-9 focus-visible:border-[hsl(var(--forest))] focus-visible:ring-[hsl(var(--forest))]/20"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-muted">
            <AlertTriangle className="size-6 text-[hsl(var(--forest))]" />
          </div>
          <p className="text-sm font-bold text-[hsl(var(--forest))]">No gap reports yet</p>
          <p className="text-xs text-muted-foreground">Gaps will appear here as the Expert AI reviews documents</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((gap) => {
            const title = getFieldValue(gap, '/text', 'text') ?? 'Untitled gap';
            const severity = getFieldValue(gap, '/attributes/@sev', 'Severity') ?? '—';
            const type = getFieldValue(gap, '/attributes/@type', 'Gap Type') ?? '—';
            const doc = getFieldValue(gap, '/attributes/@doc', 'Document') ?? '—';
            const section = getFieldValue(gap, '/attributes/@sectn', 'Section');
            const status = getFieldValue(gap, '/attributes/@status', 'Resolution') ?? '—';
            const description = getFieldValue(gap, '/attributes/@gap', 'Gap Description');
            const fix = getFieldValue(gap, '/attributes/@sugg', 'Suggested Fix');

            return (
              <div key={gap.id} className="rounded-lg border border-l-[3px] border-l-[hsl(var(--forest))] bg-card p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className={cn('mt-0.5 size-4 shrink-0', severityTone(severity))} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{title}</p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <Badge variant="outline" className={cn('text-xs', severityBadge(severity))}>
                          {severity}
                        </Badge>
                        <Badge variant="outline" className="text-xs">
                          {type}
                        </Badge>
                        <Badge variant="outline" className={cn('text-xs', statusTone(status))}>
                          {status}
                        </Badge>
                      </div>
                    </div>
                  </div>
                  <div className="text-right text-xs text-muted-foreground">
                    <p>{doc}</p>
                    {section != null && <p>§ {section}</p>}
                  </div>
                </div>
                {description != null && <p className="mt-3 text-sm text-muted-foreground">{description}</p>}
                {fix != null && (
                  <div className="mt-2 rounded bg-muted/50 p-2.5">
                    <p className="text-xs font-medium text-muted-foreground">Suggested Fix</p>
                    <p className="mt-0.5 text-sm">{fix}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
