import { useEffect } from 'react';
import { useConvexAuth } from 'convex/react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RegistrationListQuery, RequestListQuery } from './admin';
import type { RegistrationStatus } from './schema';
import { api, clean, fn } from './client';
import { useLiveSync } from './live';
import type { IssuedPassword, NewStaff, StaffAccessChange, StaffAccount } from './admin';
import { useAuth } from '@/auth/AuthProvider';

/** Query keys in one place, so mutations can refresh exactly what changed. */
export const keys = {
  stats: ['stats'] as const,
  registrations: (q?: RegistrationListQuery) => (q ? (['registrations', q] as const) : (['registrations'] as const)),
  registration: (id: string) => ['registration', id] as const,
  requests: (q?: RequestListQuery) => (q ? (['requests', q] as const) : (['requests'] as const)),
  request: (id: string) => ['request', id] as const,
};

/** Live args only once signed in (the live subscription is authenticated by Convex Auth). */
const whenSignedIn = <T extends object>(authed: boolean, args: T) => (authed ? args : null);

export function useStats() {
  const authed = useConvexAuth().isAuthenticated;
  useLiveSync(fn.stats, whenSignedIn(authed, {}), keys.stats);
  return useQuery({ queryKey: keys.stats, queryFn: api.stats });
}

export const useRegistrations = (q: RegistrationListQuery) =>
  useQuery({ queryKey: keys.registrations(q), queryFn: () => api.registrations(q), placeholderData: keepPreviousData });

/** Live: a student's updates (or a file they remove) show without a reload. */
export function useRegistration(id: string) {
  const authed = useConvexAuth().isAuthenticated;
  useLiveSync(fn.registration, whenSignedIn(authed, { studentId: id }), keys.registration(id));
  return useQuery({ queryKey: keys.registration(id), queryFn: () => api.registration(id) });
}

export function useRequests(q: RequestListQuery) {
  const authed = useConvexAuth().isAuthenticated;
  useLiveSync(fn.requests, whenSignedIn(authed, { query: clean(q) }), keys.requests(q));
  return useQuery({ queryKey: keys.requests(q), queryFn: () => api.requests(q), placeholderData: keepPreviousData });
}

export function useRequest(id: string) {
  const authed = useConvexAuth().isAuthenticated;
  useLiveSync(fn.request, id ? whenSignedIn(authed, { id }) : null, keys.request(id));
  return useQuery({ queryKey: keys.request(id), queryFn: () => api.request(id) });
}

export function useSetRegistrationStatus(studentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { status: Exclude<RegistrationStatus, 'draft'>; note?: string }) =>
      api.setRegistrationStatus(studentId, v.status, v.note),
    onSuccess: (registration) => {
      qc.setQueryData(keys.registration(studentId), (old: { student: unknown } | undefined) =>
        old ? { ...old, registration } : old,
      );
      void qc.invalidateQueries({ queryKey: keys.registrations() });
      void qc.invalidateQueries({ queryKey: keys.stats });
    },
  });
}

export function useReply(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => api.reply(id, body),
    onSuccess: (request) => {
      qc.setQueryData(keys.request(id), (old: { student: unknown } | undefined) => (old ? { ...old, request } : old));
      void qc.invalidateQueries({ queryKey: keys.requests() });
      void qc.invalidateQueries({ queryKey: keys.stats });
    },
  });
}

export function useSetRequestStatus(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (status: 'open' | 'in_progress' | 'resolved') => api.setRequestStatus(id, status),
    onSuccess: (request) => {
      qc.setQueryData(keys.request(id), (old: { student: unknown } | undefined) => (old ? { ...old, request } : old));
      void qc.invalidateQueries({ queryKey: keys.requests() });
      void qc.invalidateQueries({ queryKey: keys.stats });
    },
  });
}

// ───────── Staff (admins only) ─────────

export const staffKey = ['staff'] as const;

/** The staff directory. Only admins can load it (the backend checks too). */
export function useStaffList() {
  const isAdmin = useAuth().staff?.role === 'admin';
  return useQuery({ queryKey: staffKey, queryFn: api.staff.list, enabled: isAdmin });
}

/** Wraps a staff change so the list refreshes with the saved account afterwards. */
function useStaffMutation<V, R extends StaffAccount | IssuedPassword>(run: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (result) => {
      const account: StaffAccount =
        'temporaryPassword' in result ? (result as IssuedPassword).account : (result as StaffAccount);
      qc.setQueryData<StaffAccount[]>(staffKey, (old) =>
        old ? (old.some((a) => a.id === account.id) ? old.map((a) => (a.id === account.id ? account : a)) : [...old, account]) : old,
      );
      void qc.invalidateQueries({ queryKey: staffKey });
    },
  });
}

export const useCreateStaff = () => useStaffMutation((v: NewStaff) => api.staff.create(v));
export const useUpdateStaffAccess = () =>
  useStaffMutation((v: { id: string } & StaffAccessChange) => api.staff.updateAccess(v.id, { role: v.role, permissions: v.permissions }));
export const useSetStaffActive = () => useStaffMutation((v: { id: string; active: boolean }) => api.staff.setActive(v.id, v.active));
export const useResetStaffPassword = () => useStaffMutation((id: string) => api.staff.resetPassword(id));

// ───────── Audit ─────────

const logged = new Set<string>();

/** Records once per page visit that this officer opened a student's record (the backend keeps an audit log). */
export function useLogView(kind: 'registration' | 'request', target: string, loaded: boolean) {
  useEffect(() => {
    const key = `${kind}:${target}`;
    if (!loaded || !target || logged.has(key)) return;
    logged.add(key);
    api.logView(kind, target).catch(() => logged.delete(key));
    return () => {
      // Leaving the page: log again on the next visit (StrictMode's immediate re-run keeps the entry).
      setTimeout(() => logged.delete(key), 1000);
    };
  }, [kind, target, loaded]);
}
