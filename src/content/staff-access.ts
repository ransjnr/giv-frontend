import type { StaffRole } from '@/api/admin';
import type { StaffAccount, StaffPermission } from '@/api/staff';
import type { Tone } from './staff';

/** Wording for the Staff & access page. */

export const roleLabel: Record<StaffRole, { label: string; description: string }> = {
  officer: { label: 'Officer', description: 'Works on the areas you choose.' },
  admin: { label: 'Admin', description: 'Everything, plus managing staff.' },
};

/** Each area has a "see" permission and an "act" permission; acting needs seeing. */
export const ACCESS_AREAS: {
  key: 'registrations' | 'requests';
  label: string;
  view: StaffPermission;
  act: StaffPermission;
  viewLabel: string;
  actLabel: string;
}[] = [
  {
    key: 'registrations',
    label: 'Registrations',
    view: 'registrations.view',
    act: 'registrations.update',
    viewLabel: 'View submitted registrations',
    actLabel: 'Change status and write notes to students',
  },
  {
    key: 'requests',
    label: 'Support requests',
    view: 'requests.view',
    act: 'requests.reply',
    viewLabel: 'View support requests',
    actLabel: 'Reply to students and change request status',
  },
];

export type AccountState = 'active' | 'invited' | 'deactivated';

export const accountState = (a: Pick<StaffAccount, 'active' | 'lastSignInAt'>): AccountState =>
  !a.active ? 'deactivated' : a.lastSignInAt ? 'active' : 'invited';

export const accountStateLabel: Record<AccountState, { label: string; tone: Tone }> = {
  active: { label: 'Active', tone: 'done' },
  invited: { label: 'Not signed in yet', tone: 'new' },
  deactivated: { label: 'Deactivated', tone: 'muted' },
};

/** "Registrations: view & act · Requests: view only" */
export function accessSummary(a: Pick<StaffAccount, 'role' | 'permissions'>): string {
  if (a.role === 'admin') return 'Full access and staff management';
  const parts = ACCESS_AREAS.flatMap((area) =>
    a.permissions.includes(area.act)
      ? [`${area.label}: view & act`]
      : a.permissions.includes(area.view)
        ? [`${area.label}: view only`]
        : [],
  );
  return parts.length ? parts.join(' · ') : 'No access';
}
