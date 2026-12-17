# Ability Connect: GIV admin

The dashboard where staff of the KNUST **Gender Inclusion and Vulnerability (GIV) Office** review student
registrations, agree support plans and answer support requests. Built by the **Responsible AI Lab (RAIL), KNUST**.

Students use the separate student portal (`pwd-frontend`). Both talk to the shared backend, `pwd-giv-backend`;
this app uses its `/api/admin/*` routes (see that repo's `docs/api-admin.md`).

## Run it

Start the backend first. In `pwd-giv-backend`:

```bash
npm run dev              # Convex backend (local deployment on http://127.0.0.1:3210)
npm run seed:sample      # in a second terminal: demo accounts plus fictional sample data
```

Then here:

```bash
npm install
npm run dev              # http://localhost:5174
```

Sign in with a demo staff account from the backend README (development only; never shown on the site).

| Script | What it does |
|---|---|
| `npm run dev` | Dev server on port 5174 (the backend already allows this port) |
| `npm run build` | Type-check and production build |
| `npm run preview` | Serve the production build on port 4174 |
| `npm run typecheck` | Type-check only |

The app calls the Convex deployment at `VITE_CONVEX_URL`, or http://127.0.0.1:3210 when it isn't set (see
[`.env.example`](.env.example)). For a deployment, set `VITE_CONVEX_URL` to the deployment URL. The overview,
sidebar counts, request queue and request conversations update live as students send requests and replies.
[`vercel.json`](vercel.json) makes page links work on Vercel.

## Stack

React 19, Vite, TypeScript, Tailwind CSS v4 and **shadcn/ui** (Radix, "Nova" style), with its dashboard and sidebar
blocks as the starting template. TanStack Query for server data, React Router, React Hook Form + Zod,
Recharts (through shadcn charts), Lucide icons and Poppins. Light, dark, or follow the device.

## Structure

```
src/
  api/          schema.ts and admin.ts (copies of the backend contract), client.ts (all API calls), queries.ts (data hooks),
                staff.ts (staff management)
  auth/         staff sign-in (Convex Auth, work email), session-expiry warning, sign-out when the server ends a session
  components/   ui/ (shadcn components), layout/ (sidebar, header, Ctrl+K search), data table, status badges, page helpers
  content/      options.ts (copy of the student portal's labels), staff.ts (staff-facing status wording),
                staff-access.ts (roles and access wording)
  features/     overview, registrations (list, detail, status dialog), requests (queue, conversation), staff, auth
  lib/          dates, theme
```

`src/api/schema.ts` and `src/api/admin.ts` are copies of the backend's `src/contract/` files, the master copies.
Change those first, then copy them here. `src/content/options.ts` is a copy of the student portal's labels, so staff
and students see the same words.

## Privacy and accessibility

- Staff sign in with their work email through Convex Auth. The session is kept for the browser tab only (it ends when
  the tab closes) and lasts at most 8 hours; staff are warned five minutes before. Deactivating someone signs them out
  straight away. Signing out clears all cached student data.
- No student data is written to `localStorage`; only the colour theme is.
- Opening a student's registration or request is recorded in the backend's audit log.
- When a student spoke an answer instead of typing it, the recording is shown under the answer with **Listen** and
  what the student's phone or browser heard as they spoke. Each listen is recorded in the audit log too.
- Consent is shown first on every registration. If a student hasn't agreed to share with their department or hall,
  the page says so.
- Target: WCAG 2.2 AA. Keyboard-only use, visible focus, screen-reader landmarks and headings, focus moved to each
  new page's heading, and charts repeated as text.

## Staff & access (admins)

Admins see **Staff & access** in the sidebar (`/staff`). They can add staff, choose what each officer can view or act
on (registrations, support requests), reset passwords (a one-time temporary password is shown once), and deactivate or
reactivate accounts. Nobody can change their own role or deactivate themselves, and the last active admin can't be
removed. Officers who open `/staff` are told to ask an admin.

Staff accounts live in the backend (`staff:*` functions), so people added here can sign in straight away with
their temporary password, and the backend enforces each officer's permissions and the rules above.

## Plan

See [`docs/plan.md`](docs/plan.md) for the three phases. Phase 1 is done.
