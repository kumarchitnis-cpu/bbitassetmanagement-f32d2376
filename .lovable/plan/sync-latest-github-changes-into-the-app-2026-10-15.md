# Sync latest GitHub changes into the app

Your GitHub repo has commits from Oct 12–14 ("ManageEngine Integration", "email services", "asset report", "menu bar", "invoice issue", "remove equipment", "remove duplicate", "new build") that landed after the original port. Lovable does not auto-import from an existing GitHub repository, so these changes will be ported manually.

## What will be updated

1. **Navigation redesign ("menu bar")** — grouped sidebar (Workspace / Asset operations / Administration), user menu popover in the top bar, mobile navigation menu, breadcrumbs.
2. **Dashboard changes** — warranty coverage card (under/out of warranty counts), employee asset requests panel, simplified overview copy.
3. **Removed sections ("remove equipment", "remove duplicate")** — the repo's tab list no longer includes Procurement, Vendors, and Service desk; the app will match the repo's current 11-tab structure.
4. **Asset report ("asset report")** — new report/export behavior from the repo's assets routes.
5. **Invoice fix ("invoice issue")** — whatever correction that commit made to invoice handling.
6. **Email services** — the repo added Gmail-based email sending; this will be evaluated and, if it requires Google workspace credentials, surfaced as a decision point rather than silently dropped.
7. **ManageEngine integration** — admin-only integration endpoints; will be ported only if the current UI actually uses them (earlier version did not).
8. **Styling** — the repo's `index.css` changes (247 diff lines) merged into the app stylesheet.
9. **"Need a hand" card removed** from the sidebar, matching the repo.

## What stays as-is

- Sign-in keeps using Lovable's Google sign-in (the repo's raw Google Identity Services code will not be ported — it would break the working login).
- The backend stays on Lovable Cloud; repo server routes are used only as the reference for behavior.
- Existing data (including the test asset BB-LAP-0001) is untouched.

## Technical notes

- Re-diff `src/App.tsx`, `src/index.css`, `src/lib/api.ts`, and `server/routes/*` from a fresh clone against the project; port each change, adapting API calls to the Cloud compatibility layer in `src/lib/api.ts`.
- Keep prior type fixes (PageTitle optional props, settings keys, RPC argument typing) intact while merging.
- Verify with a clean build, then a signed-in browser check of the dashboard, navigation, and asset register.
- If any change needs a database schema update, it goes through a migration with proper grants and policies.
