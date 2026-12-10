# DARB (دَرْب) – Phased Implementation Blueprint & Troubleshooting Guide

**Purpose:** This document serves as the functional & architectural implementation checklist for the AI coding agent (Gemini Antigravity) and the development team. It translates the **DARB Phase 1–3 Software Architecture Document** into 6 sequential, testable build phases, specifies exact database and API invariants, and documents concrete troubleshooting playbooks for common implementation pitfalls.

---

## 1. Golden Architectural Rules (Never Violate)

Before writing any code, enforce these 10 non-negotiable architectural invariants across the repository:

1. **Acyclic Modular Monolith (`MOD-01`):**
   * Folder structure inside `server/src/modules/`: `auth`, `accounts`, `access`, `academic`, `attendance`, `assessment`, `progress`, `support`, `followup`, `ai-assist`, `dashboard`, `export`, `audit`.
   * Cross-module calls must go through each module's public `index.ts` interface. `attendance` and `assessment` **must never** import `support`, `progress`, or `ai-assist`.
2. **Deny-by-Default RBAC + SQL Organizational Scope (`SEC-01`, `DD-06`):**
   * Every Express route must register its allowed roles in a central route registry.
   * `AccessPolicy.scopeFor(actor)` returns a `Scope` object (`admin`, `department_id`, `teacher_id`, or `student_id`) that is injected directly into SQL `WHERE` clauses. Out-of-scope resources return `HTTP 404`; unauthorized roles return `HTTP 403`.
3. **Token-Derived Student Portal (`DD-07`, `SEC-03`):**
   * All student endpoints (`/api/me/profile`, `/api/me/attendance`, `/api/me/results`, `/api/me/progress`) extract `studentId` exclusively from `req.user.sub` (verified JWT). Reject any query parameter attempting to pass `studentId` with `HTTP 422`.
4. **Admin-Only Account & Password Custody (`FR32`, `DD-15`):**
   * Users cannot self-reset passwords or edit profile identifiers. Only `POST /api/admin/users/:id/reset-password` and `PATCH /api/admin/users/:id` can modify credentials/profiles, and they **must** revoke all active rows in `SESSIONS` for that user in the same transaction.
5. **Idempotent Bulk Attendance Save with Row Locking (`DD-08`, `REL-01`):**
   * `PUT /api/sections/:id/attendance/:date/:period` runs inside a single transaction: `SELECT ... FOR UPDATE` on `ATTENDANCE_SESSIONS`, validates all $\le 30$ enrolled students, computes row diffs, returns `200` immediately if diff is empty (safe double-click), returns `409` if `expectedVersion` is stale with non-empty diff, or upserts changes + increments `version` + writes `AUDIT_LOGS`.
6. **Same-Transaction Audit Logging (`DD-09`, `SEC-05`):**
   * `AuditService.record(tx, entry)` must receive the active Knex transaction `tx`. If a mutation rolls back, its audit row rolls back too.
7. **Deterministic Pure-Function Support Rules (`TST-01`, `DD-10`):**
   * `AbsenceRule`, `LowScoreRule`, and `ProgressDeclineRule` must be pure functions (`evaluate(evidence, params)`) with zero SQL or HTTP imports and an injected `Clock` interface.
8. **Cooperative Cancellation (`DD-16`, `FR38`):**
   * Frontend attaches `AbortController` to dashboard/history/export requests. Express listens to `req.on('close')` and runs `KILL QUERY <mysqlThreadId>` on long-running read connections.
9. **PII-Stripped, Timeout-Bounded `AI Assist` (`DD-17`, `FR39`):**
   * `AIAssistService` must pass data through `PIIStripper` (removing student names, codes, and IDs) before calling the external LLM API with a strict `3000 ms` `AbortSignal.timeout(3000)`. Any timeout or `5xx` returns a graceful fallback status without blocking manual case creation.
10. **Uniform Response Envelope (`MOD-05`):**
    * Success: `{ "data": ..., "meta": { "page"?: number, "pageSize"?: number, "total"?: number } }`
    * Error: `{ "error": { "code": string, "message": string, "details"?: [{ "field": string, "message": string }], "requestId": string } }`

---

## 2. Sequential Build Phases & Verification Gates

Build and verify the system strictly in the following **6 phases**. Do not proceed to the next phase until the current phase's **Verification Gate** passes.

### Phase A: Project Scaffolding, Kernel, Database Migrations & Deterministic Seed
* **Deliverables:**
  * Monorepo setup: `server/` (Node.js LTS, Express, TypeScript, Knex, `mysql2`, `zod`, `bcrypt`, `jsonwebtoken`) and `client/` (React, TypeScript, Vite, Tailwind CSS, Framer Motion, React Hook Form).
  * `server/src/kernel/`: `config.ts` (Zod-validated `.env`), `clock.ts` (`SystemClock` & `FixedClock`), `txManager.ts` (with MySQL thread ID tracking for `KILL QUERY`), `errors.ts`, `logger.ts` (`requestId`), and shared `schemas/` (Zod).
  * Knex migrations (`up` & `down`) creating all tables from **Diagram F7**: `USERS`, `STAFF_PROFILES`, `STUDENT_PROFILES`, `DEPARTMENTS`, `SUBJECTS`, `CLASS_SECTIONS` (`CHECK capacity BETWEEN 1 AND 30`), `TIMETABLE_SLOTS` (`UK(section_id, weekday, period_no)` and `UK(teacher_id, weekday, period_no)`), `ENROLLMENTS`, `ATTENDANCE_SESSIONS`, `ATTENDANCE_RECORDS` (composite FK to `ENROLLMENTS`), `ASSESSMENTS`, `SCORES` (composite FK to `ENROLLMENTS`), `SUPPORT_RULE_SETTINGS`, `FLAG_DISMISSALS`, `FOLLOW_UP_CASES` (`CHECK` non-blank note on `Closed`/`Cancelled`), `SESSIONS`, `LOGIN_ATTEMPTS`, `AUDIT_LOGS`.
  * Deterministic seed script (`npm run seed`) using a fixed PRNG seed (`seedrandom`) generating 1 school, 3 departments, 1 Admin, 3 Head Teachers, 12 Teachers, 120 Students, 18 Sections, timetables, 14 days of attendance, and sample assessments.
  * `GET /api/health` checking API + MySQL connectivity (`<= 200 ms`, `200` healthy / `503` degraded).
* **Verification Gate A:**
  * `npm run migrate:up && npm run seed` succeeds in `< 30 s` with 0 manual SQL steps.
  * Running `npm run seed` twice yields identical row counts and table checksums.
  * `GET /api/health` returns `200 OK`.

### Phase B: Security Backbone, Auth, Admin Custody & Academic Setup
* **Deliverables:**
  * Express middleware pipeline: `requestId` $\rightarrow$ `rateLimiter` $\rightarrow$ `authenticate` (JWT verification + active `SESSIONS` lookup) $\rightarrow$ `authorize` (route registry check) $\rightarrow$ `validate` (Zod strict schemas) $\rightarrow$ `errorHandler`.
  * `auth` module: `POST /api/auth/login` (5 failures in 15 min per username+IP $\rightarrow$ `429`; constant-time `bcrypt` dummy hash when user unknown; 15m JWT + `HttpOnly SameSite=Strict` refresh cookie), `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me`.
  * `accounts` module (Admin only): `GET /api/admin/users`, `POST /api/admin/users`, `PATCH /api/admin/users/:id`, `POST /api/admin/users/:id/reset-password` (revokes all `SESSIONS` + audits), disable account (blocks disabling self or last active Admin; automatically reassigns open `FOLLOW_UP_CASES` to department Head Teacher).
  * `academic` & `access` modules: CRUD for departments, subjects, sections, timetables (preventing student & teacher slot clashes), and enrollments (locking section row `FOR UPDATE` to enforce $\le 30$ cap).
  * `audit` module: `GET /api/admin/audit-logs` with filters (`actorId`, `entityType`, `action`, `from`, `to`).
* **Verification Gate B:**
  * Automated route-enumeration test confirms 100% of endpoints declare RBAC rules.
  * Cross-role negative tests verify non-Admins get `403` on `/api/admin/*`, and Admin session revocation immediately invalidates existing tokens.

### Phase C: Attendance Engine, Assessments & Longitudinal Student Progress
* **Deliverables:**
  * `attendance` module:
    * `GET /api/sections/:id/attendance/:date/:period` (verifies scope + scheduled timetable slot).
    * `PUT /api/sections/:id/attendance/:date/:period` (transactional bulk save, `FOR UPDATE`, diff check, optimistic `version`, 7-day teacher edit window, same-transaction `AUDIT_LOGS`).
    * `PATCH /api/sections/:id/attendance/:date/:period/records/:studentId` (single-entry correction with mandatory reason $\ge 5$ chars; unlimited window for Head Teacher, 7 days for Teacher).
    * `GET /api/attendance` (paginated history, max 50/page, SQL `WHERE` filters).
  * `assessment` & `progress` modules:
    * `POST /api/sections/:id/assessments`, `DELETE /api/assessments/:id` (allowed only when `published_at IS NULL` and `score_count = 0`), `PUT /api/assessments/:id/scores` (transactional batch, `0 <= value <= maxScore`), `POST /api/assessments/:id/publish`.
    * `ProgressService`: computes per-student attendance %, `Late` count (punctuality advisory at $\ge 3$ `Late` marks), published score average, and rolling trend direction (`Improving`, `Steady`, `Needs Attention`).
  * Student self-service endpoints: `GET /api/me/profile`, `GET /api/me/attendance`, `GET /api/me/results`, `GET /api/me/progress` (allowlisted DTOs, strict Zod query validation rejecting unknown params).
* **Verification Gate C:**
  * Fault-injection test at row 1, 15, and 30 of a bulk attendance `PUT` leaves 0 partial rows (`ROLLBACK`).
  * 100 concurrent/duplicate `PUT` submissions produce exact 1 row per student/session.
  * Cross-student parameter tampering (`?studentId=...`) on `/api/me/*` returns `422`.

### Phase D: Support Rules Engine, Follow-Up Case Lifecycle, Dashboards, CSV Export & AI Assist
* **Deliverables:**
  * `support` module: Strategy interface `SupportRule` with pure implementations `AbsenceRule`, `LowScoreRule`, and `ProgressDeclineRule`. Endpoints: `GET /api/flags`, `GET /api/flags/:studentId/:sectionId/:ruleKey` (returns rule, window, threshold, observed, evidence rows, and non-diagnosis disclaimer), `POST /api/flag-dismissals` (with optional `suppressUntil`), `DELETE /api/flag-dismissals/:id` (Undo), `GET/PUT /api/rule-settings`.
  * `followup` module: `POST /api/cases` (prevents duplicate open case per `(student_id, section_id, rule_key)`), `GET /api/cases`, `PATCH /api/cases/:id` (transitions across `Open`, `InProgress`, `Closed`, `Cancelled`; requires non-blank note for `Closed`/`Cancelled`; only Head Teacher/Admin can reopen).
  * `dashboard` & `export` modules:
    * `GET /api/dashboard/teacher`, `/department`, `/school` ($\le 10$ SQL queries, aggregate counts + top 10 flags/cases).
    * `GET /api/export/attendance.csv`, `/scores.csv`, `/cases.csv` (SQL scope, 10,000-row cap, neutralizes `=,+,-,@` prefixes, writes `AUDIT_LOGS` before streaming, supports `KILL QUERY` on client abort).
  * `ai-assist` module: `POST /api/ai/draft-action-plan` and `POST /api/ai/translate-filter` with `PIIStripper`, $3\text{ s}$ timeout, and `AIUnavailable` fallback.
* **Verification Gate D:**
  * Unit tests on `SupportRule` achieve $\ge 90\%$ branch coverage in `< 5 s`.
  * Dashboard query counter assertion confirms $\le 10$ SQL queries per request.
  * CSV export test verifies formula injection prefixes are escaped (`'=...`) and out-of-scope rows = 0.

### Phase E: Interactive React SPA & Accessible Visuals
* **Deliverables:**
  * Shared Zod validation + TypeScript API client (`AbortController` cancellation, single-flight refresh, `requestId` error toast).
  * **Role Portals:**
    * *Teacher Workspace:* Today's schedule cards, **30-Student Interactive Roster Grid** (default `Present`, `"Mark all present"` button, tactile status pills with keyboard shortcuts `P`/`A`/`L`/`E`, inline field errors $\le 200\text{ ms}$, truthful `"Saving..."` $\rightarrow$ `"Saved"` / `"Not saved"` preserving inputs), Assessment grading grid, and Follow-up task list.
    * *Head Teacher Dashboard:* Aggregate KPI cards, animated attendance/grade progress bars (`prefers-reduced-motion` compliant), top-10 flags table, **Slide-Over `"Why this flag appeared"` Evidence Drawer** (with one-click Dismiss/Undo, Create Case, and `"Draft Action Plan"` AI button), and cancellable CSV export button.
    * *Student Portal (`/me`):* Clean, distraction-free view with animated attendance & score progress bars, punctuality badge, and published grades table (0 staff controls).
    * *Admin Console:* User management & Password Reset modal, Department/Section/Timetable builder with clash alerts, Global Rule Settings, and filterable Audit Log viewer.
* **Verification Gate E:**
  * All 4 role flows work end-to-end against the live MySQL backend with distinct Loading (skeleton shimmer), Empty, Error (with Retry), and Success states.

### Phase F: Automated Test Suite, Load Verification & CI Pipeline
* **Deliverables:**
  * `npm test` running unit, contract, RBAC matrix (`4 roles × all endpoints`), rollback fault-injection, and negative scope tests against isolated `darb_test` schema in `< 3 min`.
  * `k6` script verifying RTC targets (`roster P95 <= 500 ms`, `bulk PUT P95 <= 800 ms`, `dashboard P95 <= 1,000 ms`).
  * GitHub Actions workflow (`.github/workflows/ci.yml`) with MySQL 8.4 service container + dependency-cruiser boundary check.

---

## 3. Coding Troubleshooting & Pitfall Playbook

If the coding agent or developer encounters issues during implementation, consult this diagnostic table first:

| Symptom / Failure Mode | Root Cause | Exact Architectural Fix |
| --- | --- | --- |
| **MySQL `ER_DUP_ENTRY` on `SUPPORT_RULE_SETTINGS` when `department_id` is `NULL`** | In MySQL, `UNIQUE (rule_key, department_id)` treats multiple `NULL` values as distinct, allowing duplicate global default rows. | Add a generated column `dept_scope_id BIGINT AS (IFNULL(department_id, 0)) STORED` and place `UNIQUE (rule_key, dept_scope_id)`. |
| **Multiple open follow-up cases created for the same student/section/rule** | Standard `UNIQUE (student_id, section_id, rule_key)` blocks creating a new case *after* an old one was `Closed` or `Cancelled`. | Add a generated column `active_case_key VARCHAR(120) AS (IF(status IN ('Open','InProgress'), CONCAT(student_id,':',section_id,':',IFNULL(rule_key,'manual')), NULL)) STORED` with `UNIQUE (active_case_key)`. |
| **Double-clicking Save in Attendance UI triggers `409 Conflict` instead of `200 OK`** | Incrementing `version` unconditionally before checking whether any student's status actually changed causes the second identical request to fail the version check. | In `AttendanceService.saveSession`, compute the diff *first*. If `changedRows.length === 0`, `ROLLBACK` the read lock and return `200 OK` with current `version` (`DD-08`). |
| **`SameSite=Strict` refresh cookie not sent during local Vite development** | Vite runs on `localhost:5173` while Express runs on `localhost:4000` (cross-port/origin if misconfigured or using wrong domain). | Configure Vite's `server.proxy` (`/api` $\rightarrow$ `http://localhost:4000`) so browser requests share one origin (`localhost:5173`). |
| **Race condition / logout loop when two browser tabs refresh JWT simultaneously** | Rotating refresh tokens on every `/auth/refresh` call invalidates the cookie for a second tab refreshing milliseconds later. | Do **not** rotate refresh tokens (`DD-05`). Keep the 8-hour hashed refresh token valid until expiry, logout, or Admin password reset. |
| **Student sees `0 results` instead of an error banner when MySQL stops** | Frontend catches HTTP `500`/`503` and defaults `data = []`, rendering the empty state instead of the error state (`AVL-01`). | Separate `status: 'loading' | 'error' | 'success'` in the query hook. Render `<EmptyState />` *only* when `status === 'success' && items.length === 0`. |
| **Admin disables a Teacher, leaving `FOLLOW_UP_CASES` assigned to an inactive user** | `accounts` disables `USERS.status` without checking active cases owned by that `teacher_id`. | Inside `AccountsService.disableUser(tx, userId)`, query open/in-progress cases owned by `userId` and reassign `owner_id` to `DEPARTMENTS.head_user_id` within `tx`. |
| **CSV export opens in Excel and executes `=cmd|'/C calc'!A0` formula payload** | Unsanitized user-entered notes or names starting with `=`, `+`, `-`, or `@` execute as spreadsheet formulas (`AS-16`). | In `export/csvSanitizer.ts`, prefix any string cell matching `/^[=+\-@]/` with a single quote `'` before CSV serialization. |
| **External LLM API slow response hangs Node.js event loop or blocks case modal** | Missing `AbortSignal` timeout on `fetch()` to the LLM endpoint. | Wrap every `HttpLLMClient` call with `AbortSignal.timeout(3000)` and catch `AbortError` $\rightarrow$ return `{ fallback: true }` so the UI immediately enables manual note entry. |
| **Test suite accidentally wipes or seeds the demo `darb` database** | `.env` loaded during `npm test` points to `DB_NAME=darb` instead of `darb_test`. | Add a startup guard in `tests/setup.ts`: `if (!process.env.DB_NAME?.endsWith('_test')) throw new Error('Refusing to run tests on non-test DB');`. |