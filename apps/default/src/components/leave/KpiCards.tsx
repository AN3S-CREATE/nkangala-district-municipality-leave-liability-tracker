import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatZAR, type LiabilitySummary } from '@/lib/leaveLogic';
import { AlertTriangle, Users, Wallet, ShieldCheck } from 'lucide-react';

interface KpiItem {
  label: string;
  value: string;
  icon: typeof Wallet;
  iconWrap: string;
  iconColor: string;
  valueColor: string;
  accent: boolean;
}

export function KpiCards({ summary, isLoading }: { summary: LiabilitySummary; isLoading?: boolean }) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} className="border-0 shadow-md">
            <CardHeader className="pb-2">
              <Skeleton className="h-3 w-20" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-8 w-24" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  const items: KpiItem[] = [
    {
      label: 'Total Leave Liability',
      value: formatZAR(summary.totalLiability),
      icon: Wallet,
      iconWrap: 'bg-[hsl(var(--forest))]/10',
      iconColor: 'text-[hsl(var(--forest))]',
      valueColor: 'text-[hsl(var(--forest))]',
      accent: true,
    },
    {
      label: 'Employees Tracked',
      value: String(summary.employeesCount),
      icon: Users,
      iconWrap: 'bg-[hsl(var(--forest-light))]/10',
      iconColor: 'text-[hsl(var(--forest-light))]',
      valueColor: 'text-[hsl(var(--forest-light))]',
      accent: true,
    },
    {
      label: 'Critical Debt',
      value: String(summary.criticalCount),
      icon: AlertTriangle,
      iconWrap: 'bg-destructive/10',
      iconColor: 'text-destructive',
      valueColor: 'text-destructive',
      accent: false,
    },
    {
      label: 'Optimal Status',
      value: String(summary.optimalCount),
      icon: ShieldCheck,
      iconWrap: 'bg-[hsl(var(--success))]/10',
      iconColor: 'text-[hsl(var(--success))]',
      valueColor: 'text-[hsl(var(--success))]',
      accent: false,
    },
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Card
              key={item.label}
              className={`group border-0 shadow-md transition-all duration-300 hover:-translate-y-1 hover:shadow-lg ${
                item.accent ? 'border-t-[3px] border-t-[hsl(var(--gold))]' : ''
              }`}
            >
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {item.label}
                  <span className={`flex size-7 items-center justify-center rounded-full ${item.iconWrap}`}>
                    <Icon className={`size-3.5 ${item.iconColor}`} />
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className={`text-xl font-extrabold tracking-tight sm:text-2xl ${item.valueColor}`}>
                  {item.value}
                </p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {summary.flaggedCount > 0 && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg border border-[hsl(var(--warning))]/40 bg-[hsl(var(--warning))]/10 px-3 py-2 text-xs font-medium text-foreground"
        >
          <AlertTriangle className="size-3.5 shrink-0 text-[hsl(var(--warning))]" />
          {summary.flaggedCount} employee record{summary.flaggedCount !== 1 ? 's' : ''} carry data-quality
          warnings. Review them on the Risk Dashboard before running the ZAR audit.
        </p>
      )}
    </div>
  );
}
