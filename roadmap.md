# Migration: bigbasket ITAM (GitHub → Lovable)

- [x] Clone + inspect repo (React SPA + Express + SQLite, 14 tables, JWT/Google auth, OpenAI features)
- [x] Enable Lovable Cloud
- [ ] Read all source files (App.tsx, api.ts, server routes)
- [ ] Write migration ledger (.lovable/migrate-external-project/ledger.json)
- [ ] Create DB schema migration (14 tables, roles, RLS, sequences, profile trigger)
- [ ] Enable email auth + Google sign-in
- [ ] Rebuild frontend as TanStack Start routes (dashboard, assets, invoices, tickets, purchase requests, inventory, maintenance, write-offs, employee requests, documents, notifications, audit, users, assistant, auth)
- [ ] Port server logic to server functions (RBAC, sequences, notifications, audit)
- [ ] Port AI features to Lovable AI Gateway (invoice extraction, assistant Q&A)
- [ ] Verify build + flows
- [ ] Handoff: request data exports (SQLite → CSV) for existing records
