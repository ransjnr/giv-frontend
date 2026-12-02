import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/sonner';
import { ConvexAuthProvider } from '@convex-dev/auth/react';
import { ApiError, authApi, convex } from '@/api/client';
import { AuthProvider } from '@/auth/AuthProvider';
import { ThemeProvider } from '@/lib/theme';
import { router } from '@/app/router';
import './index.css';

// Staff details were once kept in the browser while the staff API was being built; they now live on the server.
try {
  localStorage.removeItem('giv.staff');
} catch {
  /* storage blocked */
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      // Don't retry what won't change (signed out, not found, not allowed).
      retry: (count, error) => !(error instanceof ApiError && [401, 403, 404, 422].includes(error.status)) && count < 2,
      refetchOnWindowFocus: true,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        {/* Staff sessions are kept for this browser tab only. */}
        <ConvexAuthProvider client={convex} api={authApi} storage={window.sessionStorage} ambientSignIns={[]}>
          <AuthProvider>
            <TooltipProvider>
              <RouterProvider router={router} />
              <Toaster position="top-right" closeButton />
            </TooltipProvider>
          </AuthProvider>
        </ConvexAuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
);
