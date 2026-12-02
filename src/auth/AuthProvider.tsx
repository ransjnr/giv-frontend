import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useConvexAuth } from 'convex/react';
import { useAuthActions } from '@convex-dev/auth/react';
import { useSignInWithUsernamePassword } from '@convex-dev/auth/methods/username-password/react';
import { toast } from 'sonner';
import { api, ApiError, convex, fn, SESSION_ENDED_EVENT, signedInAt } from '@/api/client';
import { useLiveSync } from '@/api/live';
import type { StaffMember } from '@/api/admin';
import { Spinner } from '@/components/ui/spinner';

/*
 * Staff sign-in, on Convex Auth: work email and password. Sessions end 8 hours after sign-in (the backend enforces
 * this); we warn five minutes before. The session is kept for this browser tab only.
 */

/** Why the last session ended, shown on the sign-in page. */
export type SignOutReason = 'signed_out' | 'expired';

type AuthState = {
  staff: StaffMember | null;
  status: 'loading' | 'signed-in' | 'signed-out';
  signOutReason: SignOutReason | null;
  login: (email: string, password: string) => Promise<void>;
  logout: (reason?: SignOutReason) => void;
};

const AuthContext = createContext<AuthState | null>(null);
const WARN_BEFORE_MS = 5 * 60_000;
const BAD_LOGIN = 'That email and password do not match. Check them and try again.';
const meKey = ['me'] as const;

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const { signOut } = useAuthActions();
  const { signIn } = useSignInWithUsernamePassword({ signInWithUsernamePassword: fn.signIn });
  const [signOutReason, setSignOutReason] = useState<SignOutReason | null>(null);

  // Who is signed in, kept live: a deactivated account or an ended session signs out straight away.
  useLiveSync(fn.me, isAuthenticated ? {} : null, meKey);
  const me = useQuery({ queryKey: meKey, queryFn: api.me, enabled: isAuthenticated, retry: false });
  const staff = isAuthenticated ? (me.data?.staff ?? null) : null;

  const logout = useCallback(
    (reason: SignOutReason = 'signed_out') => {
      void signOut(); // ends the session on the server too
      signedInAt.clear();
      qc.clear(); // never keep student data in memory after sign-out
      setSignOutReason(reason);
    },
    [qc, signOut],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const result = await signIn({ username: email.trim().toLowerCase(), password });
      if (result.status !== 'complete') {
        const e = result.userError;
        if (e.error === 'RATE_LIMITED') {
          const minutes = Math.max(1, Math.ceil(e.retryAfterMs / 60_000));
          throw new ApiError(`Too many sign-in attempts. Please wait ${minutes} minute${minutes === 1 ? '' : 's'} and try again.`, 429);
        }
        if (e.error === 'OTHER_ERROR') {
          // A deactivated account is refused by the backend during sign-in; say the same as a wrong password.
          const cause = (e as { cause?: unknown }).cause;
          if (cause && String(cause).includes('do not match')) throw new ApiError(BAD_LOGIN, 401);
          throw new ApiError("We couldn't reach the server. Check your connection and try again.", 0);
        }
        throw new ApiError(BAD_LOGIN, 401);
      }
      // Only staff accounts can use the dashboard.
      try {
        qc.setQueryData(meKey, await convex.query(fn.me, {}));
      } catch {
        await signOut();
        throw new ApiError(BAD_LOGIN, 401);
      }
      signedInAt.set(Date.now());
      setSignOutReason(null);
    },
    [qc, signIn, signOut],
  );

  // The backend ended the session (8 hours passed, deactivated, or signed out elsewhere).
  useEffect(() => {
    const onEnded = () => logout('expired');
    window.addEventListener(SESSION_ENDED_EVENT, onEnded);
    return () => window.removeEventListener(SESSION_ENDED_EVENT, onEnded);
  }, [logout]);
  const wasSignedIn = useRef(false);
  useEffect(() => {
    if (staff) wasSignedIn.current = true;
    else if (wasSignedIn.current && !isLoading && !isAuthenticated) {
      wasSignedIn.current = false;
      if (signOutReason === null) setSignOutReason('expired');
      qc.clear();
    }
  }, [staff, isLoading, isAuthenticated, signOutReason, qc]);
  useEffect(() => {
    if (isAuthenticated && me.error instanceof ApiError && me.error.status === 401) logout('expired');
  }, [isAuthenticated, me.error, logout]);

  // Warn five minutes before the 8-hour session ends, then sign out when it does.
  const sessionMaxMs = me.data?.sessionMaxMs;
  useEffect(() => {
    if (!staff || !sessionMaxMs) return;
    const started = signedInAt.get() ?? Date.now();
    if (!signedInAt.get()) signedInAt.set(started);
    const left = started + sessionMaxMs - Date.now();
    const warn = setTimeout(
      () =>
        toast.warning('Your session ends in 5 minutes', {
          description: 'Finish what you are doing and sign in again to keep working.',
          duration: 60_000,
        }),
      Math.max(0, left - WARN_BEFORE_MS),
    );
    const end = setTimeout(() => logout('expired'), Math.max(0, left));
    return () => {
      clearTimeout(warn);
      clearTimeout(end);
    };
  }, [staff, sessionMaxMs, logout]);

  const status: AuthState['status'] =
    isLoading || (isAuthenticated && !staff && !me.error) ? 'loading' : staff ? 'signed-in' : 'signed-out';

  const value = useMemo(
    () => ({ staff, status, signOutReason, login, logout }),
    [staff, status, signOutReason, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Wrap private routes. Sends signed-out staff to /login and back afterwards. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading')
    return (
      <div role="status" className="flex min-h-dvh items-center justify-center gap-2 text-muted-foreground">
        <Spinner aria-hidden /> Checking your sign-in…
      </div>
    );
  if (status === 'signed-out') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <>{children}</>;
}
