import { useEffect, useState } from 'react';
import { CheckIcon, CopyIcon, KeyRoundIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { IssuedPassword } from '@/api/staff';

/** Shows a new account's (or a reset's) temporary password once, with a copy button. */
export function PasswordDialog({
  issued,
  reason,
  onClose,
}: {
  issued: IssuedPassword | null;
  reason: 'created' | 'reset';
  onClose: () => void;
}) {
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => setCopied('idle'), [issued]);
  if (!issued) return null;
  const { account, temporaryPassword } = issued;
  const firstName = account.fullName.split(' ')[0];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`Ability Connect GIV Admin\nEmail: ${account.email}\nTemporary password: ${temporaryPassword}`);
      setCopied('copied');
    } catch {
      setCopied('failed');
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{reason === 'created' ? `${firstName} has been added` : `New password for ${firstName}`}</DialogTitle>
          <DialogDescription>
            Give {firstName} these sign-in details privately, in person or by phone. Ask them to change the password
            after they sign in.
          </DialogDescription>
        </DialogHeader>

        <dl className="grid gap-3 rounded-lg border bg-muted/40 p-4 text-sm">
          <div className="grid gap-0.5">
            <dt className="text-muted-foreground">Email</dt>
            <dd className="font-medium break-all">{account.email}</dd>
          </div>
          <div className="grid gap-1">
            <dt className="text-muted-foreground">Temporary password</dt>
            <dd>
              <code className="inline-flex items-center gap-2 rounded-md border bg-background px-2.5 py-1.5 font-mono text-base select-all">
                <KeyRoundIcon aria-hidden className="size-4 text-muted-foreground" />
                {temporaryPassword}
              </code>
            </dd>
          </div>
        </dl>

        <Alert>
          <AlertDescription>This password is shown only once. Copy it before you close this window.</AlertDescription>
        </Alert>

        <p aria-live="polite" className="min-h-5 text-sm font-medium text-primary">
          {copied === 'copied'
            ? 'Copied to the clipboard.'
            : copied === 'failed'
              ? 'Copying isn’t allowed here. Select the password and copy it yourself.'
              : ''}
        </p>

        <DialogFooter>
          <Button variant="outline" onClick={copy}>
            {copied === 'copied' ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
            Copy details
          </Button>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
