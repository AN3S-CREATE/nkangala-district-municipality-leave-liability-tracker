import { Button } from '@/components/ui/button';
import { Building2, Clock, FileText, Lock, LogOut, Phone, RefreshCw, Settings, Shield } from 'lucide-react';
import { ThemeToggle } from '@/components/leave/ThemeToggle';

export type MainNavId = 'leave' | 'documents';

const NAV_ITEMS: Array<{ id: MainNavId; label: string; icon: typeof Building2 }> = [
  { id: 'leave', label: 'Leave Liability', icon: Building2 },
  { id: 'documents', label: 'Document Workspace', icon: FileText },
];

export function AppHeader({
  userDisplayName,
  activeNav,
  onNavChange,
  onRefresh,
  isRefreshing,
  onSignOut,
  onOpenPrivacy,
  onOpenSettings,
}: {
  userDisplayName: string;
  activeNav: MainNavId;
  onNavChange: (id: MainNavId) => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  onSignOut: () => void;
  onOpenPrivacy: () => void;
  onOpenSettings: () => void;
}) {
  return (
    <>
      {/* ===== TOP UTILITY BAR ===== */}
      <div className="bg-[hsl(var(--topbar-green))] text-[hsl(var(--topbar-green-foreground))]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs font-medium sm:px-6">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-1.5">
              <Phone className="size-3" />
              <span>013 243 2253</span>
            </span>
            <span className="hidden items-center gap-1.5 sm:flex">
              <Clock className="size-3" />
              <span>Mon-Fri: 08:00 — 16:00</span>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1.5">
              <Shield className="size-3" />
              <span className="hidden sm:inline">{userDisplayName}</span>
            </span>
            <span className="mx-1 hidden h-4 w-px bg-current opacity-30 sm:block" />
            <ThemeToggle />
            <Button
              variant="ghost"
              size="sm"
              onClick={onOpenPrivacy}
              className="h-6 gap-1 px-2 text-xs font-medium text-[hsl(var(--topbar-green-foreground))] hover:bg-[hsl(var(--topbar-green-foreground))]/15 hover:text-[hsl(var(--topbar-green-foreground))]"
            >
              <Lock className="size-3" />
              POPIA
            </Button>
          </div>
        </div>
      </div>

      {/* ===== MAIN HEADER ===== */}
      <header className="sticky top-0 z-20 border-b bg-card shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center gap-6 px-4 py-3 sm:px-6">
          <div className="flex shrink-0 items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-full bg-[hsl(var(--forest))] sm:size-11">
              <Building2 className="size-5 text-[hsl(var(--forest-foreground))] sm:size-6" />
            </div>
            <div className="hidden sm:block">
              <p className="text-xs font-bold uppercase leading-tight tracking-wide text-[hsl(var(--forest))]">
                NKANGALA District
              </p>
              <p className="text-[10px] font-semibold uppercase leading-tight tracking-wider text-muted-foreground">
                Municipality
              </p>
              <p className="text-[9px] leading-tight text-muted-foreground">
                HR — Leave Liability Provisioning
              </p>
            </div>
          </div>

          <nav className="hidden flex-1 items-center gap-1 md:flex" aria-label="Main">
            {NAV_ITEMS.map((item) => {
              const isActive = activeNav === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => onNavChange(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center gap-1.5 rounded-md px-4 py-2 text-sm font-semibold transition-all duration-200 ${
                    isActive
                      ? 'bg-[hsl(var(--gold))] text-[hsl(var(--gold-foreground))] shadow-sm'
                      : 'text-foreground hover:bg-[hsl(var(--gold))]/15 hover:text-[hsl(var(--forest))]'
                  }`}
                >
                  <Icon className="size-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-1.5">
            <div className="hidden text-xs text-muted-foreground sm:block">
              <span className="font-medium text-[hsl(var(--forest))]">District of Excellence</span>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={onRefresh}
              aria-label="Refresh data"
              className="text-muted-foreground hover:text-[hsl(var(--forest))]"
            >
              <RefreshCw className={`size-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={onOpenSettings}
              aria-label="Open local settings"
              className="text-muted-foreground hover:text-[hsl(var(--forest))]"
            >
              <Settings className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={onSignOut}
              aria-label="Sign out"
              className="text-muted-foreground hover:text-destructive"
            >
              <LogOut className="size-4" />
            </Button>
          </div>
        </div>

        {/* Mobile tabs */}
        <div className="flex border-t md:hidden">
          {NAV_ITEMS.map((item) => {
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onNavChange(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex-1 py-2.5 text-center text-xs font-semibold transition-colors ${
                  isActive
                    ? 'border-b-2 border-[hsl(var(--gold))] bg-[hsl(var(--gold))]/10 text-[hsl(var(--forest))]'
                    : 'text-muted-foreground'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </header>
    </>
  );
}
