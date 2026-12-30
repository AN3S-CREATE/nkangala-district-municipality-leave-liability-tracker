import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AlertTriangle, Building2, Clock, LogIn, Phone, RefreshCw, Shield } from 'lucide-react';

function AuthTopStrip() {
  return (
    <div className="bg-[hsl(var(--topbar-green))] px-4 py-2 text-[hsl(var(--topbar-green-foreground))]">
      <div className="mx-auto flex max-w-7xl items-center gap-2 text-xs">
        <Phone className="size-3" />
        <span>013 243 2253</span>
        <span className="ml-4 hidden items-center gap-1 sm:flex">
          <Clock className="size-3" />
          Mon-Fri: 08:00 — 16:00
        </span>
      </div>
    </div>
  );
}

export function AuthLoadingScreen() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <AuthTopStrip />
      <div className="flex flex-1 flex-col items-center justify-center gap-6 p-6">
        <div className="flex size-20 items-center justify-center rounded-full bg-[hsl(var(--forest))] shadow-lg">
          <Building2 className="size-10 text-[hsl(var(--forest-foreground))]" />
        </div>
        <div className="space-y-3 text-center">
          <h1 className="text-2xl font-extrabold text-[hsl(var(--forest))]">
            NKANGALA District Municipality
          </h1>
          <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            District of Excellence &amp; Climate Smart Innovation
          </p>
          <div className="flex justify-center gap-1 pt-4" aria-hidden="true">
            <Skeleton className="h-2 w-20 rounded-full" />
            <Skeleton className="h-2 w-14 rounded-full" />
            <Skeleton className="h-2 w-24 rounded-full" />
          </div>
          <p className="sr-only" role="status">
            Opening the local workspace…
          </p>
        </div>
      </div>
    </div>
  );
}

export function AuthErrorScreen({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <AuthTopStrip />
      <div className="flex flex-1 flex-col items-center justify-center gap-6 p-6" role="alert">
        <div className="flex size-20 items-center justify-center rounded-full bg-destructive/20 shadow-lg">
          <AlertTriangle className="size-10 text-destructive" />
        </div>
        <div className="space-y-2 text-center">
          <h1 className="text-xl font-extrabold text-destructive">Sign-in Error</h1>
          <p className="max-w-sm text-sm text-muted-foreground">
            Authentication failed. This can happen after a new registration if the session was not
            fully established.
          </p>
          <details className="mx-auto max-w-sm text-left">
            <summary className="cursor-pointer text-xs text-muted-foreground">
              Technical details
            </summary>
            <p className="mt-1 break-all rounded bg-muted px-3 py-2 font-mono text-xs text-muted-foreground">
              {message}
            </p>
          </details>
        </div>
        <Button
          onClick={onRetry}
          size="lg"
          className="gap-2 bg-[hsl(var(--forest))] font-bold text-[hsl(var(--forest-foreground))] shadow-md transition-all hover:bg-[hsl(var(--forest-dark))] hover:shadow-lg"
        >
          <RefreshCw className="size-4" />
          Retry sign-in
        </Button>
        <p className="text-xs text-muted-foreground">If this persists, contact your system administrator.</p>
      </div>
    </div>
  );
}

export function SignInScreen({ onSignIn }: { onSignIn: () => void }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <AuthTopStrip />
      <div className="flex flex-1 flex-col items-center justify-center gap-6 p-6">
        <div className="flex size-20 items-center justify-center rounded-full bg-[hsl(var(--forest))] shadow-lg">
          <Shield className="size-10 text-[hsl(var(--forest-foreground))]" />
        </div>
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-extrabold text-[hsl(var(--forest))]">
            NKANGALA District Municipality
          </h1>
          <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            HR Leave Liability Provisioning
          </p>
          <p className="max-w-sm pt-2 text-sm text-muted-foreground">
            This system contains confidential employee data protected under POPIA. Continue to
            unlock the local workspace on this workstation.
          </p>
        </div>
        <Button
          onClick={onSignIn}
          size="lg"
          className="gap-2 bg-[hsl(var(--gold))] font-bold text-[hsl(var(--gold-foreground))] shadow-md transition-all hover:bg-[hsl(var(--gold-hover))] hover:shadow-lg"
        >
          <LogIn className="size-4" />
          Continue to workspace
        </Button>
      </div>
    </div>
  );
}
