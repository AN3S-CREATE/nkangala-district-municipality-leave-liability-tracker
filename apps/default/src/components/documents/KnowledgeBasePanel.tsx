import * as React from 'react';
import { Brain, Search, TrendingUp, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { PROJECTS } from '@/config/agents';
import { useProjectNodes } from '@/hooks/use-project-nodes';
import { getFieldNumber, getFieldValue } from '@/lib/genesis-data';
import { formatDateSafe } from '@/lib/date';

export function KnowledgeBasePanel() {
  const { nodes: entries, isLoading, error, retry } = useProjectNodes(PROJECTS.knowledgeBase);
  const [search, setSearch] = React.useState('');

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q === '') return entries;
    return entries.filter((e) => {
      const title = (getFieldValue(e, 'text', '/text') ?? '').toLowerCase();
      const pattern = (getFieldValue(e, 'Pattern / Lesson', '/attributes/@patrn') ?? '').toLowerCase();
      return title.includes(q) || pattern.includes(q);
    });
  }, [entries, search]);

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-16 text-center" role="alert">
        <Brain className="size-8 text-destructive" />
        <p className="text-sm font-medium">Could not load knowledge base</p>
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
          placeholder="Search knowledge base..."
          aria-label="Search knowledge base"
          className="border-2 pl-9 focus-visible:border-[hsl(var(--forest))] focus-visible:ring-[hsl(var(--forest))]/20"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-muted">
            <Brain className="size-6 text-[hsl(var(--forest))]" />
          </div>
          <p className="text-sm font-bold text-[hsl(var(--forest))]">Knowledge base is empty</p>
          <p className="text-xs text-muted-foreground">
            Patterns and lessons learned from finalized documents will compound here
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((entry) => {
            const title = getFieldValue(entry, '/text', 'text') ?? 'Untitled entry';
            const domain = getFieldValue(entry, '/attributes/@domn', 'Domain');
            const pattern = getFieldValue(entry, '/attributes/@patrn', 'Pattern / Lesson');
            const status = getFieldValue(entry, '/attributes/@status', 'Status') ?? '—';
            const discovered = getFieldValue(entry, '/attributes/@discv', 'Discovered');
            const sourceDoc = getFieldValue(entry, '/attributes/@srcDoc', 'Source Document');
            const frequency = getFieldNumber(entry, '/attributes/@freq', 'Frequency') ?? 0;

            return (
              <div key={entry.id} className="rounded-lg border border-l-[3px] border-l-[hsl(var(--forest))] bg-card p-4 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{title}</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {domain != null && (
                        <Badge variant="outline" className="text-xs">
                          {domain}
                        </Badge>
                      )}
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-xs',
                          status.toLowerCase() === 'active'
                            ? 'border-[hsl(var(--success))]/30 text-[hsl(var(--success))]'
                            : 'text-muted-foreground',
                        )}
                      >
                        {status}
                      </Badge>
                    </div>
                  </div>
                  {frequency > 0 && (
                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                      <TrendingUp className="size-3" />
                      <span>{frequency}x</span>
                    </div>
                  )}
                </div>
                {pattern != null && <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{pattern}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  {sourceDoc != null && <span>From: {sourceDoc}</span>}
                  {discovered != null && (
                    <span className="flex items-center gap-1">
                      <Clock className="size-3" />
                      {formatDateSafe(discovered)}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
