import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Lock } from 'lucide-react';

/**
 * Operational POPIA notice. It intentionally does NOT claim legal compliance
 * on behalf of the municipality: the Information Officer owns the official
 * PAIA/POPIA manual and privacy policy.
 */
export function PrivacyNoticeDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Lock className="size-5 text-[hsl(var(--forest))]" />
            Privacy &amp; POPIA notice
          </DialogTitle>
          <DialogDescription>
            How this application processes employee personal information.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-sm text-muted-foreground">
          <section className="space-y-1">
            <h3 className="font-semibold text-foreground">Purpose</h3>
            <p>
              To record employee leave balances and calculate the municipality&apos;s leave
              liability provision for financial and workforce planning.
            </p>
          </section>

          <section className="space-y-1">
            <h3 className="font-semibold text-foreground">Information processed</h3>
            <p>
              Employee number, name, cost centre/division, daily rate, leave days and the derived
              liability amount. No ID numbers, bank details, health data or contact details are
              collected by this app.
            </p>
          </section>

          <section className="space-y-1">
            <h3 className="font-semibold text-foreground">Access control</h3>
            <p>
              This standalone installation runs on a municipal workstation. Access is restricted to
              the local operator profile configured in Settings; all ledger and document records
              stay in this browser&apos;s local storage (IndexedDB / localStorage) on this device.
            </p>
          </section>

          <section className="space-y-1">
            <h3 className="font-semibold text-foreground">Retention</h3>
            <p>
              Ledger records remain on this workstation for the period determined by the
              municipality&apos;s records-retention schedule. Use Settings → Data to export, import or
              reset the local workspace. CSV/JSON exports are the user&apos;s responsibility and should
              be deleted when no longer needed.
            </p>
          </section>

          <section className="space-y-1">
            <h3 className="font-semibold text-foreground">Exports and sharing</h3>
            <p>
              CSV export contains personal information. The app asks for confirmation before
              export. Do not email or share exports with anyone who is not authorised to process
              them.
            </p>
          </section>

          <section className="space-y-1">
            <h3 className="font-semibold text-foreground">Your rights</h3>
            <p>
              Employees may request access to, or correction of, their personal information. Direct
              those requests to the municipality&apos;s Information Officer.
            </p>
          </section>

          <p className="rounded-lg border bg-muted/40 p-3 text-xs">
            This is an operational notice, not the municipality&apos;s official privacy policy. For
            the authoritative PAIA/POPIA manual and the Information Officer&apos;s contact details,
            consult the municipality&apos;s published records.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
