import { useEffect, useId, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { AlertCircleIcon, ShieldCheckIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Spinner } from '@/components/ui/spinner';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from '@/components/ui/field';
import { STAFF_ROLES, type StaffRole } from '@/api/admin';
import { normalisePermissions, STAFF_PERMISSIONS, type IssuedPassword, type StaffAccount, type StaffPermission } from '@/api/staff';
import { useCreateStaff, useUpdateStaffAccess } from '@/api/queries';
import { ACCESS_AREAS, roleLabel } from '@/content/staff-access';

const schema = z.object({
  fullName: z.string().trim().min(2, 'Enter their full name').max(120, 'Use 120 characters or fewer'),
  email: z.email('Enter a work email address, for example name@knust.edu.gh').trim().toLowerCase().max(200),
  role: z.enum(STAFF_ROLES),
  permissions: z.array(z.enum(STAFF_PERMISSIONS)),
});
type Values = z.infer<typeof schema>;

const OFFICER_DEFAULT: StaffPermission[] = [...STAFF_PERMISSIONS];

/**
 * Add a staff member, or change an existing one's role and access.
 * Adding returns a one-time password, which the page shows next.
 */
export function StaffDialog({
  open,
  onOpenChange,
  account,
  accounts,
  selfId,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The account being edited; absent when adding. */
  account?: StaffAccount;
  accounts: StaffAccount[];
  selfId: string;
  onCreated: (issued: IssuedPassword) => void;
}) {
  const id = useId();
  const create = useCreateStaff();
  const update = useUpdateStaffAccess();
  const [formError, setFormError] = useState('');
  const editing = !!account;
  const isSelf = account?.id === selfId;
  const onlyAdmin =
    account?.role === 'admin' && account.active && accounts.filter((a) => a.role === 'admin' && a.active).length <= 1;
  const roleLocked = isSelf || onlyAdmin;

  const defaults = (): Values => ({
    fullName: account?.fullName ?? '',
    email: account?.email ?? '',
    role: account?.role ?? 'officer',
    permissions: account ? normalisePermissions(account.role, account.permissions) : OFFICER_DEFAULT,
  });
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: defaults() });
  const { errors, isDirty } = form.formState;
  const role = form.watch('role');
  const pending = create.isPending || update.isPending;

  // Fresh form each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    form.reset(defaults());
    setFormError('');
    create.reset();
    update.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, account?.id]);

  const onSubmit = form.handleSubmit((v) => {
    const permissions = normalisePermissions(v.role, v.permissions);
    if (v.role === 'officer' && permissions.length === 0) {
      form.setError('permissions', { message: 'Choose at least one area this officer can use' });
      document.getElementById(`${id}-${ACCESS_AREAS[0].view}`)?.focus();
      return;
    }
    if (!editing && accounts.some((a) => a.email === v.email)) {
      form.setError('email', { message: 'Someone already has an account with this email' }, { shouldFocus: true });
      return;
    }
    setFormError('');
    if (account) {
      update.mutate(
        { id: account.id, role: v.role, permissions },
        {
          onSuccess: (saved) => {
            toast.success(`${saved.fullName}'s access is updated`);
            onOpenChange(false);
          },
          onError: (e) => setFormError(e.message),
        },
      );
    } else {
      create.mutate(
        { fullName: v.fullName, email: v.email, role: v.role, permissions },
        {
          onSuccess: (issued) => {
            onOpenChange(false);
            onCreated(issued);
          },
          onError: (e) => setFormError(e.message),
        },
      );
    }
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{account ? `Edit ${account.fullName}` : 'Add a staff member'}</DialogTitle>
          <DialogDescription>
            {account
              ? account.email
              : 'They get a temporary password to sign in with. Share it with them privately.'}
          </DialogDescription>
        </DialogHeader>

        <form id={`${id}-form`} noValidate onSubmit={onSubmit} className="flex flex-col gap-6">
          {!editing && (
            <FieldGroup className="gap-4">
              <Field data-invalid={!!errors.fullName}>
                <FieldLabel htmlFor={`${id}-name`}>Full name</FieldLabel>
                <Input
                  id={`${id}-name`}
                  autoComplete="off"
                  aria-invalid={!!errors.fullName}
                  aria-describedby={errors.fullName ? `${id}-name-error` : undefined}
                  {...form.register('fullName')}
                />
                <FieldError id={`${id}-name-error`}>{errors.fullName?.message}</FieldError>
              </Field>
              <Field data-invalid={!!errors.email}>
                <FieldLabel htmlFor={`${id}-email`}>Work email</FieldLabel>
                <Input
                  id={`${id}-email`}
                  type="email"
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={!!errors.email}
                  aria-describedby={errors.email ? `${id}-email-error` : `${id}-email-hint`}
                  {...form.register('email')}
                />
                {errors.email ? (
                  <FieldError id={`${id}-email-error`}>{errors.email.message}</FieldError>
                ) : (
                  <FieldDescription id={`${id}-email-hint`}>They sign in with this address.</FieldDescription>
                )}
              </Field>
            </FieldGroup>
          )}

          <FieldSet disabled={roleLocked}>
            <FieldLegend variant="label">Role</FieldLegend>
            <Controller
              control={form.control}
              name="role"
              render={({ field }) => (
                <RadioGroup
                  value={field.value}
                  onValueChange={(v) => {
                    field.onChange(v as StaffRole);
                    form.clearErrors('permissions');
                  }}
                  className="grid gap-2 sm:grid-cols-2"
                  disabled={roleLocked}
                >
                  {STAFF_ROLES.map((r) => (
                    <FieldLabel key={r} htmlFor={`${id}-${r}`}>
                      <Field orientation="horizontal">
                        <FieldContent>
                          <FieldTitle id={`${id}-${r}-title`}>{roleLabel[r].label}</FieldTitle>
                          <FieldDescription id={`${id}-${r}-desc`}>{roleLabel[r].description}</FieldDescription>
                        </FieldContent>
                        <RadioGroupItem
                          value={r}
                          id={`${id}-${r}`}
                          aria-labelledby={`${id}-${r}-title`}
                          aria-describedby={`${id}-${r}-desc`}
                        />
                      </Field>
                    </FieldLabel>
                  ))}
                </RadioGroup>
              )}
            />
            {roleLocked && (
              <FieldDescription>
                {isSelf
                  ? 'You can’t change your own role.'
                  : 'This is the only active admin. Make someone else an admin first.'}
              </FieldDescription>
            )}
          </FieldSet>

          <FieldSet data-invalid={!!errors.permissions}>
            <FieldLegend variant="label">Access</FieldLegend>
            {role === 'admin' ? (
              <Alert>
                <ShieldCheckIcon aria-hidden />
                <AlertDescription>
                  Admins can see and act on everything, and can add, change and deactivate staff.
                </AlertDescription>
              </Alert>
            ) : (
              <Controller
                control={form.control}
                name="permissions"
                render={({ field }) => {
                  const current = normalisePermissions('officer', field.value);
                  const toggle = (p: StaffPermission, on: boolean) => {
                    const area = ACCESS_AREAS.find((a) => a.view === p || a.act === p)!;
                    const next = new Set(current);
                    if (on) {
                      next.add(p);
                      if (p === area.act) next.add(area.view);
                    } else {
                      next.delete(p);
                      if (p === area.view) next.delete(area.act);
                    }
                    field.onChange([...next]);
                    form.clearErrors('permissions');
                  };
                  return (
                    <div className="grid gap-3" aria-describedby={errors.permissions ? `${id}-perm-error` : undefined}>
                      {ACCESS_AREAS.map((area) => (
                        <div key={area.key} className="rounded-lg border p-3">
                          <p className="mb-2 text-sm font-medium">{area.label}</p>
                          <div className="grid gap-2.5">
                            {[
                              [area.view, area.viewLabel],
                              [area.act, area.actLabel],
                            ].map(([p, label]) => (
                              <Field key={p} orientation="horizontal">
                                <Checkbox
                                  id={`${id}-${p}`}
                                  checked={current.includes(p as StaffPermission)}
                                  onCheckedChange={(c) => toggle(p as StaffPermission, c === true)}
                                />
                                <FieldLabel htmlFor={`${id}-${p}`} className="font-normal">
                                  {label}
                                </FieldLabel>
                              </Field>
                            ))}
                          </div>
                        </div>
                      ))}
                      <FieldError id={`${id}-perm-error`}>{errors.permissions?.message}</FieldError>
                    </div>
                  );
                }}
              />
            )}
          </FieldSet>

          {formError && (
            <Alert variant="destructive" role="alert">
              <AlertCircleIcon aria-hidden />
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          )}
        </form>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={`${id}-form`} disabled={pending || (editing && !isDirty)}>
            {pending && <Spinner aria-hidden />}
            {editing ? 'Save changes' : 'Add staff member'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
