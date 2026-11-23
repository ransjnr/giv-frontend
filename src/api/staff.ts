import { ApiError, request } from './client';
import type { StaffMember, StaffRole } from './admin';

/*
 * Staff management (admins only): list, add, change access, reset password, deactivate.
 *
 * Endpoints (to be added to pwd-giv-backend, then these types move into src/contract/admin.ts):
 *   GET   /api/admin/staff                      -> StaffAccount[]
 *   POST  /api/admin/staff                      NewStaff -> IssuedPassword
 *   PATCH /api/admin/staff/:id                  StaffAccessChange -> StaffAccount
 *   POST  /api/admin/staff/:id/active           { active } -> StaffAccount
 *   POST  /api/admin/staff/:id/reset-password   -> IssuedPassword
 * The server must enforce the same rules as `guard` below and require an admin session.
 *
 * Until those routes exist, `localStaff` keeps the directory in this browser. Set VITE_STAFF_API=server to use
 * the routes instead; nothing else changes.
 */

export const STAFF_PERMISSIONS = [
  'registrations.view',
  'registrations.update',
  'requests.view',
  'requests.reply',
] as const;
export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];

export type StaffAccount = StaffMember & {
  active: boolean;
  permissions: StaffPermission[];
  createdAt: string;
  addedBy?: string;
  lastSignInAt?: string;
};
export type NewStaff = { fullName: string; email: string; role: StaffRole; permissions: StaffPermission[] };
export type StaffAccessChange = { role: StaffRole; permissions: StaffPermission[] };
/** Returned when an account is created or its password is reset. The password is shown once, never stored. */
export type IssuedPassword = { account: StaffAccount; temporaryPassword: string };

export type StaffApi = {
  list: () => Promise<StaffAccount[]>;
  create: (v: NewStaff) => Promise<IssuedPassword>;
  updateAccess: (id: string, v: StaffAccessChange) => Promise<StaffAccount>;
  setActive: (id: string, active: boolean) => Promise<StaffAccount>;
  resetPassword: (id: string) => Promise<IssuedPassword>;
};

/** Acting on an area needs viewing it. Admins always hold everything. */
export function normalisePermissions(role: StaffRole, permissions: readonly StaffPermission[]): StaffPermission[] {
  if (role === 'admin') return [...STAFF_PERMISSIONS];
  const set = new Set(permissions);
  if (set.has('registrations.update')) set.add('registrations.view');
  if (set.has('requests.reply')) set.add('requests.view');
  return STAFF_PERMISSIONS.filter((p) => set.has(p));
}

const serverStaff: StaffApi = {
  list: () => request<StaffAccount[]>('/staff'),
  create: (v) => request<IssuedPassword>('/staff', { method: 'POST', body: v }),
  updateAccess: (id, v) => request<StaffAccount>(`/staff/${encodeURIComponent(id)}`, { method: 'PATCH', body: v }),
  setActive: (id, active) =>
    request<StaffAccount>(`/staff/${encodeURIComponent(id)}/active`, { method: 'POST', body: { active } }),
  resetPassword: (id) => request<IssuedPassword>(`/staff/${encodeURIComponent(id)}/reset-password`, { method: 'POST' }),
};

// ───────── Browser-held directory ─────────

const STORE_KEY = 'giv.staff';

/** A readable one-time password such as "kente-river-4821", from the browser's secure random source. */
function temporaryPassword() {
  const words = ['adinkra', 'baobab', 'cocoa', 'harmattan', 'kente', 'lagoon', 'mango', 'palm', 'river', 'savanna', 'shea', 'volta'];
  const [a, b, c] = crypto.getRandomValues(new Uint32Array(3));
  return `${words[a % words.length]}-${words[b % words.length]}-${1000 + (c % 9000)}`;
}

const newId = () =>
  'staff_' + Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');

function seed(actor: StaffMember): StaffAccount[] {
  const day = 86_400_000;
  const ago = (d: number) => new Date(Date.now() - d * day).toISOString();
  const all = [...STAFF_PERMISSIONS];
  const lead = 'Akosua Frimpong';
  return [
    // Whoever is signed in is always in the directory.
    { ...actor, active: true, permissions: normalisePermissions(actor.role, all), createdAt: ago(140), lastSignInAt: ago(0) },
    { id: 'staff_3fa1c2', email: 'akosua.frimpong@knust.edu.gh', fullName: lead, role: 'admin', active: true, permissions: all, createdAt: ago(210), lastSignInAt: ago(2) },
    { id: 'staff_7c21a0', email: 'abena.owusu@knust.edu.gh', fullName: 'Abena Owusu', role: 'officer', active: true, permissions: all, createdAt: ago(96), addedBy: lead, lastSignInAt: ago(0.2) },
    { id: 'staff_19be44', email: 'yaw.boateng@knust.edu.gh', fullName: 'Yaw Boateng', role: 'officer', active: true, permissions: ['registrations.view', 'registrations.update'], createdAt: ago(41), addedBy: lead, lastSignInAt: ago(4) },
    { id: 'staff_a8d5e7', email: 'efua.asante@knust.edu.gh', fullName: 'Efua Asante', role: 'officer', active: true, permissions: ['registrations.view', 'requests.view', 'requests.reply'], createdAt: ago(3), addedBy: lead },
    { id: 'staff_e04d93', email: 'kwame.mensah@knust.edu.gh', fullName: 'Kwame Mensah', role: 'officer', active: false, permissions: ['registrations.view'], createdAt: ago(260), addedBy: lead, lastSignInAt: ago(73) },
  ];
}

/** The rules the server will enforce too: nobody locks themselves out, and an active admin always remains. */
function guard(accounts: StaffAccount[], actor: StaffMember, id: string, next: { role: StaffRole; active: boolean }) {
  const target = accounts.find((a) => a.id === id);
  if (!target) throw new ApiError('That staff account no longer exists.', 404);
  if (target.id === actor.id && (next.role !== target.role || next.active !== target.active))
    throw new ApiError('You can’t change your own role or deactivate your own account.', 409);
  const otherAdmins = accounts.filter((a) => a.id !== id && a.role === 'admin' && a.active).length;
  if (target.role === 'admin' && target.active && (next.role !== 'admin' || !next.active) && otherAdmins === 0)
    throw new ApiError('There must always be at least one active admin.', 409);
  return target;
}

export function localStaff(actor: StaffMember): StaffApi {
  const read = (): StaffAccount[] => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');
      if (Array.isArray(saved) && saved.every((a) => typeof a?.id === 'string' && typeof a?.email === 'string')) {
        const accounts = saved as StaffAccount[];
        if (accounts.some((a) => a.id === actor.id)) return accounts;
        const withActor = [seed(actor)[0], ...accounts.filter((a) => a.email !== actor.email)];
        write(withActor);
        return withActor;
      }
    } catch {
      // Fall back to a fresh directory.
    }
    const fresh = seed(actor);
    write(fresh);
    return fresh;
  };
  const write = (accounts: StaffAccount[]) => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(accounts));
    } catch {
      // Storage blocked: changes last until the page is closed.
    }
  };
  const replace = (account: StaffAccount) => write(read().map((a) => (a.id === account.id ? account : a)));
  /** Small delay so loading and saving states behave as they do over the network. */
  const respond = <T,>(fn: () => T) =>
    new Promise<T>((resolve, reject) =>
      setTimeout(() => {
        try {
          if (actor.role !== 'admin') throw new ApiError('Only GIV admins can manage staff.', 403);
          resolve(structuredClone(fn()));
        } catch (e) {
          reject(e);
        }
      }, 300),
    );

  return {
    list: () => respond(read),
    create: (v) =>
      respond(() => {
        const email = v.email.trim().toLowerCase();
        if (read().some((a) => a.email === email)) throw new ApiError('A staff account with this email already exists.', 409);
        const permissions = normalisePermissions(v.role, v.permissions);
        if (!permissions.length) throw new ApiError('Choose at least one area this officer can use.', 422);
        const account: StaffAccount = {
          id: newId(),
          email,
          fullName: v.fullName.trim().replace(/\s+/g, ' '),
          role: v.role,
          active: true,
          permissions,
          createdAt: new Date().toISOString(),
          addedBy: actor.fullName,
        };
        write([...read(), account]);
        return { account, temporaryPassword: temporaryPassword() };
      }),
    updateAccess: (id, v) =>
      respond(() => {
        const accounts = read();
        const target = guard(accounts, actor, id, { role: v.role, active: accounts.find((a) => a.id === id)?.active ?? true });
        const permissions = normalisePermissions(v.role, v.permissions);
        if (!permissions.length) throw new ApiError('Choose at least one area this officer can use.', 422);
        const next = { ...target, role: v.role, permissions };
        replace(next);
        return next;
      }),
    setActive: (id, active) =>
      respond(() => {
        const accounts = read();
        const target = guard(accounts, actor, id, { role: accounts.find((a) => a.id === id)?.role ?? 'officer', active });
        const next = { ...target, active };
        replace(next);
        return next;
      }),
    resetPassword: (id) =>
      respond(() => {
        const target = read().find((a) => a.id === id);
        if (!target) throw new ApiError('That staff account no longer exists.', 404);
        if (target.id === actor.id) throw new ApiError('You can’t reset your own password here.', 409);
        if (!target.active) throw new ApiError('Reactivate this account before issuing a new password.', 409);
        return { account: target, temporaryPassword: temporaryPassword() };
      }),
  };
}

export const staffApiFor = (actor: StaffMember): StaffApi =>
  import.meta.env.VITE_STAFF_API === 'server' ? serverStaff : localStaff(actor);
