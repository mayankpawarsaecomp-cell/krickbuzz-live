# Project memory

## Product intent & audience

- Project: **Krikbuzz Live** — a live sports app (implied cricket-focused: "krik" + "buzz"), built as a monorepo (`apps/*`, `packages/*`) with a React frontend and a Node.js backend.
- Intended final scope (per task breakdown, not yet built): `packages/shared`, Prisma schema, auth, matches, WebSocket real-time layer, docs, `.env.example`.
- User works task-by-task and expects focused, incremental delivery: complete only the stated task, run tests, explain changes; avoid unrelated features or utilities.

## Brand personality & voice

- No explicit brand direction yet; no UI built beyond the Vite starter.

## Visual design & UX direction

- Frontend is still the untouched Vite + React starter; no visual design established yet.
- Stack constraints favor Tailwind classes, lucide-react icons, `@/` path alias (see `.bolt/prompt` — not restated here).

## Decisions, constraints & rationale

- Architecture: npm workspaces monorepo named `krikbuzz-live`, packages under `apps/*` and `packages/*`.
- Backend: `apps/api` (`@krikbuzz/api`) — Node.js + Express + TypeScript; port 4000 by default, configurable via `PORT`.
- Backend tooling: `tsx` for dev, `vitest` + `supertest` for tests, CORS enabled; JSON body parsing, JSON 404 handler, central error handler for predictable responses.
- Backend structure: `src/app.ts` (Express app), `src/server.ts` (bootstrap), `src/routes/health.ts`, `test/health.test.ts`.
- Root scripts: `dev:api` (backend dev), `test` (API tests), build/typecheck scripts for both frontend and API.
- Implemented endpoint: `GET /api/health` → HTTP 200, exact body `{"status":"ok"}`.
- Verified via real executions: vitest suite passed, production build passed, typecheck passed, live HTTP check returned exact expected body, frontend build unaffected.
- An earlier session was interrupted and produced no persistent work; current state was rebuilt fresh — do not assume artifacts from interrupted sessions exist.
- Note: Node backend is outside the Vite-React template default; justified by explicit user request.

## Open questions & assumptions

- Full spec exists beyond current tasks (shared package, Prisma, auth, matches, WebSocket, docs, `.env.example`) — details of those specs not yet in memory.
- Auth mechanism, database choice details, and WebSocket strategy not yet decided/recorded.
- No authentication requirements confirmed yet; when implemented, keep secrets in secure storage/env vars, never in memory or code.
- Deployment target and shared API/frontend types approach still unknown.