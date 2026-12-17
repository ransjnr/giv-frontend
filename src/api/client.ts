import { ConvexReactClient } from 'convex/react';
import { ConvexError } from 'convex/values';
import { makeFunctionReference, type DefaultFunctionArgs, type FunctionReference } from 'convex/server';
import type { ConvexAuthApi } from '@convex-dev/auth/react';
import type {
  AdminStats,
  IssuedPassword,
  NewStaff,
  Paged,
  RegistrationList,
  RegistrationListQuery,
  RequestListQuery,
  RequestSummary,
  StaffAccessChange,
  StaffAccount,
  StaffMember,
} from './admin';
import type { RegistrationRecord, RegistrationStatus, StudentRecord, SupportRequest } from './schema';

/*
 * The only place the dashboard talks to the backend (pwd-giv-backend, which runs on Convex).
 * VITE_CONVEX_URL is the deployment's address; without it, the local deployment from `npx convex dev` is used.
 *
 * Sign-in is Convex Auth: staff sign in with their work email and password, and from then on every call below is
 * authenticated automatically (see main.tsx and auth/AuthProvider.tsx). Staff sessions end after 8 hours.
 *
 * Function names and their argument/result types mirror pwd-giv-backend/convex/admin.ts, staff.ts and auth.ts.
 * The types come from our copy of the contract (./admin.ts, ./schema.ts), so the backend repo isn't a build dependency.
 */
export const CONVEX_URL = (import.meta.env.VITE_CONVEX_URL || 'http://127.0.0.1:3210').replace(/\/+$/, '');
const SIGNED_IN_AT_KEY = 'giv.signed-in-at';

/** One client for the whole app: queries, live subscriptions and sign-in all go through it. */
export const convex = new ConvexReactClient(CONVEX_URL, { unsavedChangesWarning: false });

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** When this tab signed in, for the warning before the 8-hour staff session ends. Kept for this tab only. */
export const signedInAt = {
  get(): number | null {
    try {
      const v = Number(sessionStorage.getItem(SIGNED_IN_AT_KEY));
      return Number.isFinite(v) && v > 0 ? v : null;
    } catch {
      return null;
    }
  },
  set(ms: number) {
    sessionStorage.setItem(SIGNED_IN_AT_KEY, String(ms));
  },
  clear() {
    sessionStorage.removeItem(SIGNED_IN_AT_KEY);
  },
};

/** The Convex Auth functions the provider needs. */
export const authApi: ConvexAuthApi = {
  refreshSession: makeFunctionReference<'mutation'>('auth:refreshSession') as ConvexAuthApi['refreshSession'],
  signOut: makeFunctionReference<'mutation'>('auth:signOut') as ConvexAuthApi['signOut'],
  isAuthenticated: makeFunctionReference<'query'>('auth:isAuthenticated') as ConvexAuthApi['isAuthenticated'],
};

/** Fired when the server says the session is no longer valid, so the app can sign out. */
export const SESSION_ENDED_EVENT = 'giv:session-ended';

export type RegistrationDetail = { student: StudentRecord; registration: Omit<RegistrationRecord, 'draft'> };
export type RequestDetail = { request: SupportRequest; student: StudentRecord };
type ActiveStatus = Exclude<RegistrationStatus, 'draft'>;

type None = Record<string, never>;
const q = <Args extends DefaultFunctionArgs, Result>(name: string) => makeFunctionReference<'query', Args, Result>(name);
const m = <Args extends DefaultFunctionArgs, Result>(name: string) => makeFunctionReference<'mutation', Args, Result>(name);
const a = <Args extends DefaultFunctionArgs, Result>(name: string) => makeFunctionReference<'action', Args, Result>(name);

/** Every backend function this app calls, with its types. */
export const fn = {
  signIn: makeFunctionReference<'mutation'>('auth:signInWithUsernamePassword'),
  me: q<None, { staff: StaffMember; sessionMaxMs: number }>('auth:staffMe'),

  stats: q<None, AdminStats>('admin:stats'),
  registrations: q<{ query: RegistrationListQuery }, RegistrationList>('admin:registrations'),
  registration: q<{ studentId: string }, RegistrationDetail>('admin:registration'),
  setRegistrationStatus: m<{ studentId: string; status: ActiveStatus; note?: string }, RegistrationDetail['registration']>(
    'admin:setRegistrationStatus',
  ),
  requests: q<{ query: RequestListQuery }, Paged<RequestSummary>>('admin:requests'),
  request: q<{ id: string }, RequestDetail>('admin:request'),
  reply: m<{ id: string; body: string }, SupportRequest>('admin:reply'),
  setRequestStatus: m<{ id: string; status: 'open' | 'in_progress' | 'resolved' }, SupportRequest>('admin:setRequestStatus'),
  logView: m<{ kind: 'registration' | 'request'; target: string }, null>('admin:logView'),
  openDocument: m<{ studentId: string; id: string }, string>('admin:openDocument'),
  openVoiceNote: m<{ id: string }, string>('admin:openVoiceNote'),

  staffList: q<None, StaffAccount[]>('staff:list'),
  staffCreate: a<{ staff: NewStaff }, IssuedPassword>('staff:create'),
  staffUpdateAccess: m<{ id: string; access: StaffAccessChange }, StaffAccount>('staff:updateAccess'),
  staffSetActive: m<{ id: string; active: boolean }, StaffAccount>('staff:setActive'),
  staffResetPassword: a<{ id: string }, IssuedPassword>('staff:resetPassword'),
} satisfies Record<string, FunctionReference<'query' | 'mutation' | 'action'>>;

/** Turns a backend error into an ApiError with a message that is safe to show, and signs out on an ended session. */
export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (e instanceof ConvexError) {
    const data = e.data as { message?: string; status?: number };
    const status = data.status ?? 400;
    if (status === 401) window.dispatchEvent(new Event(SESSION_ENDED_EVENT));
    return new ApiError(data.message ?? 'Something went wrong. Please try again.', status);
  }
  if (e instanceof TypeError || !navigator.onLine) {
    return new ApiError("We couldn't reach the server. Check your connection and try again.", 0);
  }
  return new ApiError('Something went wrong on our side. Please try again.', 500);
}

/** The websocket waits for a connection; give up after a while so the page can say so. */
const UNREACHABLE_MS = 20_000;

async function call<T>(run: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TypeError('timeout')), UNREACHABLE_MS);
  });
  try {
    return await Promise.race([run(), timeout]);
  } catch (e) {
    throw toApiError(e);
  } finally {
    clearTimeout(timer);
  }
}

/** Drops empty filters, so list queries only send what is set. */
export const clean = <T extends object>(o: T) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '')) as T;

const none = {} as None;

export const api = {
  me: () => call(() => convex.query(fn.me, none)),

  stats: () => call(() => convex.query(fn.stats, none)),

  registrations: (query: RegistrationListQuery) => call(() => convex.query(fn.registrations, { query: clean(query) })),
  registration: (studentId: string) => call(() => convex.query(fn.registration, { studentId })),
  setRegistrationStatus: (studentId: string, status: ActiveStatus, note?: string) =>
    call(() => convex.mutation(fn.setRegistrationStatus, { studentId, status, ...(note ? { note } : {}) })),

  requests: (query: RequestListQuery) => call(() => convex.query(fn.requests, { query: clean(query) })),
  request: (id: string) => call(() => convex.query(fn.request, { id })),
  reply: (id: string, body: string) => call(() => convex.mutation(fn.reply, { id, body })),
  setRequestStatus: (id: string, status: 'open' | 'in_progress' | 'resolved') =>
    call(() => convex.mutation(fn.setRequestStatus, { id, status })),
  /** Records that this officer opened a student's record (the backend's audit log). */
  logView: (kind: 'registration' | 'request', target: string) => call(() => convex.mutation(fn.logView, { kind, target })),
  /** A link to a file the student sent; opening it is logged. */
  openDocument: (studentId: string, id: string) => call(() => convex.mutation(fn.openDocument, { studentId, id })),
  /** A link to play a recording the student spoke an answer with; each listen is logged. */
  openVoiceNote: (id: string) => call(() => convex.mutation(fn.openVoiceNote, { id })),

  staff: {
    list: () => call(() => convex.query(fn.staffList, none)),
    create: (staff: NewStaff) => call(() => convex.action(fn.staffCreate, { staff })),
    updateAccess: (id: string, access: StaffAccessChange) => call(() => convex.mutation(fn.staffUpdateAccess, { id, access })),
    setActive: (id: string, active: boolean) => call(() => convex.mutation(fn.staffSetActive, { id, active })),
    resetPassword: (id: string) => call(() => convex.action(fn.staffResetPassword, { id })),
  },
};
