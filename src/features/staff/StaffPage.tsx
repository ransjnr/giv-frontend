import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  KeyRoundIcon,
  MoreHorizontalIcon,
  PencilIcon,
  SearchIcon,
  UserCheckIcon,
  UserPlusIcon,
  UserXIcon,
  XIcon,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Spinner } from '@/components/ui/spinner';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { StatusFilter } from '@/components/status-filter';
import { DataTable, useListParams, ROW_LINK, type Column } from '@/components/data-table';
import { EmptyState, ErrorState, PageHeader, TableSkeleton, usePageTitle } from '@/components/page';
import { ToneBadge } from '@/components/StatusBadge';
import { FilterSelect } from '@/features/registrations/RegistrationsPage';
import { useAuth } from '@/auth/AuthProvider';
import { useResetStaffPassword, useSetStaffActive, useStaffList } from '@/api/queries';
import type { IssuedPassword, StaffAccount } from '@/api/staff';
import { STAFF_ROLES } from '@/api/admin';
import { accessSummary, accountState, accountStateLabel, roleLabel } from '@/content/staff-access';
import { formatDate, initials, timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';
import { StaffDialog } from './StaffDialog';
import { PasswordDialog } from './PasswordDialog';

const DEFAULTS = { status: 'current', sort: 'name', dir: 'asc' };
type Confirm = { kind: 'deactivate' | 'reset'; account: StaffAccount } | null;

export function StaffPage() {
  usePageTitle('Staff & access');
  const { staff: me } = useAuth();
  const { get, set } = useListParams(DEFAULTS);
  const { data, error, refetch, isPending, isFetching } = useStaffList();
  const accounts = useMemo(() => data ?? [], [data]);

  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<StaffAccount | null>(null);
  const [issued, setIssued] = useState<{ value: IssuedPassword; reason: 'created' | 'reset' } | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const setActive = useSetStaffActive();
  const reset = useResetStaffPassword();

  const status = get('status') ?? 'current';
  const role = get('role');
  const sort = (get('sort') ?? 'name') as 'name' | 'lastSignIn';
  const dir = (get('dir') ?? 'asc') as 'asc' | 'desc';

  const onlyAdminId = useMemo(() => {
    const admins = accounts.filter((a) => a.role === 'admin' && a.active);
    return admins.length === 1 ? admins[0].id : null;
  }, [accounts]);

  const rows = useMemo(() => {
    const q = text.trim().toLowerCase();
    const list = accounts
      .filter((a) => (status === 'all' ? true : status === 'deactivated' ? !a.active : a.active))
      .filter((a) => !role || a.role === role)
      .filter((a) => !q || a.fullName.toLowerCase().includes(q) || a.email.includes(q));
    const by =
      sort === 'lastSignIn'
        ? (a: StaffAccount, b: StaffAccount) => (a.lastSignInAt ?? '').localeCompare(b.lastSignInAt ?? '')
        : (a: StaffAccount, b: StaffAccount) => a.fullName.localeCompare(b.fullName);
    return [...list].sort((a, b) => (dir === 'asc' ? by(a, b) : by(b, a)));
  }, [accounts, status, role, text, sort, dir]);

  const counts = {
    current: accounts.filter((a) => a.active).length,
    deactivated: accounts.filter((a) => !a.active).length,
    all: accounts.length,
  };
  const filtered = !!(text.trim() || role);

  const runConfirm = () => {
    if (!confirm) return;
    const { account, kind } = confirm;
    if (kind === 'deactivate') {
      setActive.mutate(
        { id: account.id, active: false },
        {
          onSuccess: (a) => {
            setConfirm(null);
            toast.success(`${a.fullName} is deactivated`, { description: 'They can no longer sign in.' });
          },
          onError: (e) => {
            setConfirm(null);
            toast.error(e.message);
          },
        },
      );
    } else {
      reset.mutate(account.id, {
        onSuccess: (value) => {
          setConfirm(null);
          setIssued({ value, reason: 'reset' });
        },
        onError: (e) => {
          setConfirm(null);
          toast.error(e.message);
        },
      });
    }
  };

  const reactivate = (account: StaffAccount) =>
    setActive.mutate(
      { id: account.id, active: true },
      {
        onSuccess: (a) => toast.success(`${a.fullName} can sign in again`),
        onError: (e) => toast.error(e.message),
      },
    );

  const columns: Column<StaffAccount>[] = [
    {
      id: 'name',
      header: 'Name',
      sort: 'name',
      cell: (a) => (
        <div className="flex min-w-0 items-center gap-3">
          <Avatar className="size-9 rounded-lg">
            <AvatarFallback className={cn('rounded-lg font-medium', a.active ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground')}>
              {initials(a.fullName)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="flex items-center gap-2">
              <button type="button" className={cn(ROW_LINK, 'truncate text-left')} onClick={() => setEditing(a)}>
                {a.fullName}
              </button>
              {a.id === me?.id && (
                <Badge variant="secondary" className="shrink-0">
                  You
                </Badge>
              )}
            </p>
            <p className="truncate text-sm text-muted-foreground">{a.email}</p>
            <p className="mt-1 text-xs text-muted-foreground md:hidden">
              {roleLabel[a.role].label} · {accountStateLabel[accountState(a)].label}
            </p>
          </div>
        </div>
      ),
      className: 'max-w-[16rem] sm:max-w-none',
    },
    {
      id: 'role',
      header: 'Role',
      cell: (a) => (
        <Badge variant={a.role === 'admin' ? 'default' : 'outline'} className="h-6 px-2.5">
          {roleLabel[a.role].label}
        </Badge>
      ),
      hideBelow: 'md',
    },
    {
      id: 'access',
      header: 'Access',
      cell: (a) => <p className="max-w-xs text-sm text-muted-foreground">{accessSummary(a)}</p>,
      className: 'whitespace-normal',
      hideBelow: 'lg',
    },
    {
      id: 'status',
      header: 'Status',
      cell: (a) => {
        const s = accountStateLabel[accountState(a)];
        return <ToneBadge tone={s.tone}>{s.label}</ToneBadge>;
      },
      hideBelow: 'md',
    },
    {
      id: 'lastSignIn',
      header: 'Last sign-in',
      sort: 'lastSignIn',
      cell: (a) =>
        a.lastSignInAt ? (
          <time dateTime={a.lastSignInAt} title={formatDate(a.lastSignInAt)} className="text-muted-foreground">
            {timeAgo(a.lastSignInAt)}
          </time>
        ) : (
          <span className="text-muted-foreground">Never</span>
        ),
      hideBelow: 'xl',
    },
    {
      id: 'actions',
      header: 'Actions',
      cell: (a) => (
        <RowActions
          account={a}
          isSelf={a.id === me?.id}
          isOnlyAdmin={a.id === onlyAdminId}
          onEdit={() => setEditing(a)}
          onReset={() => setConfirm({ kind: 'reset', account: a })}
          onDeactivate={() => setConfirm({ kind: 'deactivate', account: a })}
          onReactivate={() => reactivate(a)}
        />
      ),
      className: 'w-0 pr-4 text-right [&>span]:sr-only',
    },
  ];

  return (
    <>
      <PageHeader
        title="Staff & access"
        description="Add GIV staff, choose what each officer can see and do, and remove access when someone leaves."
        actions={
          <Button onClick={() => setAdding(true)}>
            <UserPlusIcon aria-hidden /> Add staff member
          </Button>
        }
      />

      <StatusFilter
        label="Show staff by status"
        value={status}
        onChange={(v) => set({ status: v })}
        options={[
          { value: 'current', label: 'Current staff', count: data ? counts.current : undefined },
          { value: 'deactivated', label: 'Deactivated', count: data ? counts.deactivated : undefined },
          { value: 'all', label: 'All', count: data ? counts.all : undefined },
        ]}
      />

      <Card className="gap-0 overflow-hidden py-0">
        <div className="flex flex-wrap items-end gap-3 border-b p-4">
          <div className="relative min-w-56 flex-1">
            <label htmlFor="staff-search" className="sr-only">
              Search staff by name or email
            </label>
            <SearchIcon
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id="staff-search"
              type="search"
              placeholder="Search name or email"
              className="pl-9"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <FilterSelect
            label="Role"
            value={role}
            options={STAFF_ROLES.map((r) => ({ value: r, label: roleLabel[r].label }))}
            onChange={(v) => set({ role: v })}
            className="w-36"
          />
          {filtered && (
            <Button
              variant="ghost"
              onClick={() => {
                setText('');
                set({ role: undefined });
              }}
            >
              <XIcon aria-hidden /> Clear filters
            </Button>
          )}
        </div>

        {error && !data ? (
          <div className="p-4">
            <ErrorState error={error} onRetry={() => refetch()} />
          </div>
        ) : isPending ? (
          <TableSkeleton rows={5} />
        ) : (
          <>
            <DataTable
              caption="GIV staff. Select a name to edit their role and access."
              columns={columns}
              rows={rows}
              rowKey={(a) => a.id}
              sort={sort}
              dir={dir}
              onSort={(s, d) => set({ sort: s, dir: d })}
              busy={isFetching && !isPending}
              emptyState={
                <EmptyState
                  title={filtered ? 'No staff match' : status === 'deactivated' ? 'No deactivated accounts' : 'No staff yet'}
                  description={
                    filtered
                      ? 'Try a different search or clear the filters.'
                      : status === 'deactivated'
                        ? 'Accounts you deactivate appear here, and can be reactivated.'
                        : 'Add the first officer to get started.'
                  }
                />
              }
            />
            <p className="border-t px-4 py-3 text-sm text-muted-foreground" aria-live="polite">
              {rows.length === accounts.length
                ? `${accounts.length} staff accounts`
                : `Showing ${rows.length} of ${accounts.length} staff accounts`}
            </p>
          </>
        )}
      </Card>

      <StaffDialog
        open={adding || !!editing}
        onOpenChange={(o) => {
          if (!o) {
            setAdding(false);
            setEditing(null);
          }
        }}
        account={editing ?? undefined}
        accounts={accounts}
        selfId={me?.id ?? ''}
        onCreated={(value) => setIssued({ value, reason: 'created' })}
      />

      <PasswordDialog issued={issued?.value ?? null} reason={issued?.reason ?? 'created'} onClose={() => setIssued(null)} />

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && !setActive.isPending && !reset.isPending && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.kind === 'deactivate'
                ? `Deactivate ${confirm.account.fullName}?`
                : `Reset ${confirm?.account.fullName}'s password?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === 'deactivate'
                ? 'They are signed out and can’t sign in again until you reactivate them. Their past replies and status changes stay on record.'
                : 'Their current password stops working straight away. You get a new temporary password to give them.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={setActive.isPending || reset.isPending}>Cancel</AlertDialogCancel>
            <Button
              variant={confirm?.kind === 'deactivate' ? 'destructive' : 'default'}
              onClick={runConfirm}
              disabled={setActive.isPending || reset.isPending}
            >
              {(setActive.isPending || reset.isPending) && <Spinner aria-hidden />}
              {confirm?.kind === 'deactivate' ? 'Deactivate' : 'Reset password'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function RowActions({
  account,
  isSelf,
  isOnlyAdmin,
  onEdit,
  onReset,
  onDeactivate,
  onReactivate,
}: {
  account: StaffAccount;
  isSelf: boolean;
  isOnlyAdmin: boolean;
  onEdit: () => void;
  onReset: () => void;
  onDeactivate: () => void;
  onReactivate: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative z-10 size-8">
          <MoreHorizontalIcon aria-hidden />
          <span className="sr-only">Actions for {account.fullName}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="truncate text-xs text-muted-foreground">{account.fullName}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={onEdit}>
          <PencilIcon aria-hidden /> Edit role and access
        </DropdownMenuItem>
        {!isSelf && account.active && (
          <DropdownMenuItem onSelect={onReset}>
            <KeyRoundIcon aria-hidden /> Reset password
          </DropdownMenuItem>
        )}
        {!isSelf && (
          <>
            <DropdownMenuSeparator />
            {account.active ? (
              <DropdownMenuItem variant="destructive" onSelect={onDeactivate} disabled={isOnlyAdmin}>
                <UserXIcon aria-hidden /> {isOnlyAdmin ? 'Deactivate (only admin)' : 'Deactivate'}
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onSelect={onReactivate}>
                <UserCheckIcon aria-hidden /> Reactivate
              </DropdownMenuItem>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The route: admins get the page; officers are told it's for admins. */
export function StaffRoute() {
  const { staff } = useAuth();
  if (staff?.role === 'admin') return <StaffPage />;
  return <AdminsOnly />;
}

function AdminsOnly() {
  usePageTitle('Staff & access');
  return (
    <PageHeader
      title="Only GIV admins can manage staff"
      description="Ask a GIV admin if you need someone added, their access changed or their password reset."
    />
  );
}
