import * as React from 'react';
import { BookOpen, Search, Link } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { PROJECTS } from '@/config/agents';
import { useProjectNodes } from '@/hooks/use-project-nodes';
import { getFieldValue } from '@/lib/genesis-data';
import { formatDateSafe } from '@/lib/date';

function confidenceTone(confidence: string): string {
  const v = confidence.toLowerCase();
  if (v.includes('high')) return 'border-[hsl(var(--success))]/30 text-[hsl(var(--success))]';
  if (v.includes('low')) return 'border-destructive/30 text-destructive';
  return 'border-[hsl(var(--warning))]/30 text-[hsl(var(--warning))]';
}

export function EvidencePanel() {
  const { nodes: items, isLoading, error, retry } = useProjectNodes(PROJECTS.evidence);
  const [search, setSearch] = React.useState('');

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q === '') return items;
    return items.filter((item) => {
      const title = (getFieldValue(item, 'text', '/text') ?? '').toLowerCase();
      const src = (getFieldValue(item, 'Source', '/attributes/@src') ?? '').toLowerCase();
      return title.includes(q) || src.includes(q);
    });
  }, [items, search]);

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-16 text-center" role="alert">
        <BookOpen className="size-8 text-destructive" />
        <p className="text-sm font-medium">Could not load evidence</p>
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
          placeholder="Search evidence..."
          aria-label="Search evidence"
          className="border-2 pl-9 focus-visible:border-[hsl(var(--forest))] focus-visible:ring-[hsl(var(--forest))]/20"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-muted">
            <BookOpen className="size-6 text-[hsl(var(--forest))]" />
          </div>
          <p className="text-sm font-bold text-[hsl(var(--forest))]">No evidence records yet</p>
          <p className="text-xs text-muted-foreground">Evidence will accumulate as documents are reviewed</p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {filtered.map((item) => {
            const title = getFieldValue(item, '/text', 'text') ?? 'Untitled evidence';
            const type = getFieldValue(item, '/attributes/@evtyp', 'Evidence Type') ?? 'Evidence';
            const confidence = getFieldValue(item, '/attributes/@confd', 'Confidence') ?? '—';
            const source = getFieldValue(item, '/attributes/@src', 'Source');
            const linkedDoc = getFieldValue(item, '/attributes/@linkd', 'Linked Document');
            const dateAdded = getFieldValue(item, '/attributes/@added', 'Date Added');

            return (
              <div key={item.id} className="rounded-lg border border-l-[3px] border-l-[hsl(var(--gold))] bg-card p-4 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{title}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <Badge variant="outline" className="text-xs">
                        {type}
                      </Badge>
                      <Badge variant="outline" className={cn('text-xs', confidenceTone(confidence))}>
                        {confidence} confidence
                      </Badge>
                    </div>
                  </div>
                </div>
                {source != null && <p className="mt-2 text-xs text-muted-foreground">{source}</p>}
                <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                  {linkedDoc != null && (
                    <span className="flex items-center gap-1">
                      <Link className="size-3" />
                      {linkedDoc}
                    </span>
                  )}
                  <span>{formatDateSafe(dateAdded)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
