import { STAFF_PERMISSIONS, type StaffPermission, type StaffRole } from './admin';

/*
 * Staff & access (admins only). The backend functions are in client.ts (api.staff.*); the types are in admin.ts,
 * a copy of the backend contract. The backend enforces every rule below as well.
 */
export {
  STAFF_PERMISSIONS,
  type IssuedPassword,
  type NewStaff,
  type StaffAccessChange,
  type StaffAccount,
  type StaffPermission,
} from './admin';

/** Acting on an area needs viewing it. Admins always hold everything. */
export function normalisePermissions(role: StaffRole, permissions: readonly StaffPermission[]): StaffPermission[] {
  if (role === 'admin') return [...STAFF_PERMISSIONS];
  const set = new Set(permissions);
  if (set.has('registrations.update')) set.add('registrations.view');
  if (set.has('requests.reply')) set.add('requests.view');
  return STAFF_PERMISSIONS.filter((p) => set.has(p));
}
