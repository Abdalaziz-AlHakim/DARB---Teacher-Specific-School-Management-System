# DARB (دَرْب) – Software Architecture Document

**Full System Architecture, Design & Validation Report (Phases 1 – 3)**

* **Project Title:** DARB (دَرْب) – School Workflow, Student Progress & Support System
* **Team:** Teamora (Group C / Tue 6:30)
* **Presented by:**
  * Abdalaziz Atef Mohammed – `231008732`
  * Mohammed Osama – `231018543`
  * Mohammed Ashraf – `231008892`
  * Mahmoud Abdalrady – `231018495`
* **Presented to:** Eng. Ahmed Tony
* **Submission Date:** December 2026
* **Live System & Demo Video Link:** `[Insert Google Drive Video Link & QR Code Here]`

---

## Table of Contents

* **Front Matter:** Glossary & Acronyms · Team Work Logs (Phases 1–3)
* **Section 1 (Phase 2 Fixes):** Log of Phase 2 Corrections & Architectural Refinements
* **Part I – Phase 1 (ASR Report):** 2 System Overview & School Policies · 3 Stakeholders · 4 Business Goals & Constraints · 5 Functional Requirements · 6 Quality Attribute Stories · 7 Utility Tree · 8 Detailed Scenarios · 9 ASRs
* **Part II – Phase 2 (ADD Architecture Design):** 10 ADD Method & Glossary · 11 Architectural Drivers & Decisions · 12 ADD Iterations (1–7) · 13 Structural, Behavioral & Deployment Diagrams (with Keys, Explanations & Draw.io Links) · 14 Design Checklists (Chapters 5, 7, 8, 9, 10 & 11)
* **Part III – Phase 3 (Architecture Validation & Verification):** 15 View-to-View Mapping · 16 Quality Attribute Visual Proofs · 17 Patterns, Tactics & Design Rationale Table · 18 Variability Guide · 19 Requirements Traceability Matrix (RTM) · 20 Live System Execution Flows & Architecture Mapping · 21 External Specialist Review

---

## Glossary & Acronyms

| Term / Acronym | Definition |
| --- | --- |
| **ADD** | Attribute-Driven Design; an iterative architecture design method driven by quality attribute scenarios. |
| **ADR / DD** | Architecture Decision Record / Design Decision documenting a key choice, rationale, and trade-offs. |
| **ASR** | Architecturally Significant Requirement; a requirement that shapes the structure or behavior of the system. |
| **C&C** | Component-and-Connector view; shows runtime executing components and their communication protocols. |
| **CSV** | Comma-Separated Values; tabular export format sanitized against spreadsheet formula injection. |
| **DTO** | Data Transfer Object; allowlisted JSON structure returned by the API to prevent data over-exposure. |
| **JWT** | JSON Web Token; short-lived (15-minute) signed bearer token carrying actor identity (`sub`, `sid`, `role`). |
| **P95 / P99** | 95th and 99th percentile latency; threshold under which 95% or 99% of requests complete. |
| **RBAC** | Role-Based Access Control combined with SQL-enforced organizational scope (Department / Section / Self). |
| **RTC** | Reference Test Conditions; standardized dataset (5,000 students) and load profile (25 concurrent users). |
| **RTM** | Requirements Traceability Matrix; maps business goals and ASRs to tactics, modules, and verification tests. |
| **SPA** | Single-Page Application; the React browser client communicating with the Express REST API. |
| **SUS** | System Usability Scale; standardized 10-item questionnaire measuring perceived usability (target $\ge 68$). |

---

## Team Work Logs (Phase 1 to Phase 3)

| Member Name & ID | Phase 1 Tasks (ASR Report) | Phase 2 Tasks (ADD Design & Diagrams) | Phase 3 Tasks (Implementation, Validation & Final Doc) | Status |
| --- | --- | --- | --- | --- |
| **Abdalaziz Atef** (`231008732`) | System overview, ASR extraction, Security & Reliability scenarios, Utility Tree | ADD Iterations 1–2 & 7, C&C/Deployment diagram (`F6`), Security & AI-Assist flows (`SD-01`, `SD-05`, `SD-06`), Data Model (`F7`) | Backend Auth/Access/AI-Assist implementation, QA Visual Proofs, ADR Rationale Table, Specialist Review coordination | Completed |
| **Mohammed Osama** (`231018543`) | Functional requirements (`FR01`–`FR37`), Stakeholder analysis, Performance scenarios | ADD Iterations 3–4, Attendance & Dashboard sequence diagrams (`SD-02`, `SD-03`), Index & query optimization | Attendance & Dashboard backend/UI implementation, k6 load testing under RTC, Live Flow screenshots & mapping | Completed |
| **Mohammed Ashraf** (`231008892`) | Usability & Modifiability stories, Business goals, School model & constraints | ADD Iteration 5, Module Layers & Uses diagrams (`F2`, `F3`), Support Rule Strategy class design (`F5`) | Support Rules, Progress Tracking & Follow-Up Case UI/API, Usability testing (SUS), Variability Guide & RTM | Completed |
| **Mahmoud Abdalrady** (`231018495`) | Availability & Testability scenarios, Reference Test Conditions (RTC), Verification map | ADD Iteration 6, Context & Domain Class diagrams (`F1`, `F4`), Testability & Usability checklists (Ch. 10 & 11) | Automated test suite (`darb_test`), CI pipeline, Seed/Reset scripts, View-to-View Mapping & Final PDF formatting | Completed |

---

## 1. Phase 2 Fixes & Architectural Refinements Log

In accordance with Phase 3 Section 1 requirements, all feedback, board diagram issues, and architectural gaps identified after Phase 2 have been resolved and logged below:

| Fix ID | Phase 2 Issue / Reviewer Feedback | Resolution Applied in Phase 3 | Updated Artifacts |
| --- | --- | --- | --- |
| **FIX-01** | **Missing Chapter 10 (Testability) and Chapter 11 (Usability) Design Checklists** in Section 13 (noted as missing in Section 9). | Added full 7-category design checklists for **Testability (14.5)** and **Usability (14.6)** aligned with Bass et al. Chapters 10 & 11, and updated Section 10. | Sections 10, 14.5, 14.6 |
| **FIX-02** | **Lack of explicit Cancellation semantics** across long-running requests, draft assessments, and follow-up cases. | Added `AbortController` + MySQL `KILL QUERY` cancellation for slow reads/exports, `DELETE` for unpublished draft assessments, and a `Cancelled` terminal state for follow-up cases. | `FR38`, `DD-16`, `F4`, `F7`, `SD-04` |
| **FIX-03** | **Absence of longitudinal student progress tracking** (flags only detected binary threshold breaches, and retroactive threshold edits distorted history). | Added `ProgressDeclineRule` and server-side student progress summaries (attendance %, score average, rolling trend direction) on `/me/progress` and teacher views. | `FR16`, `FR24`, `DD-10`, `F5`, `SD-05` |
| **FIX-04** | **Password and account detail update responsibility** needed clear operational simplicity. | Centralized all password resets and account detail updates under the **Admin** role (`POST /admin/users/{id}/reset-password`, `PATCH /admin/users/{id}`), revoking active sessions and logging every change in `AUDIT_LOGS`. | `FR32`, `DD-15`, `11.3`, `V6` |
| **FIX-05** | **Teacher double-booking gap & orphaned cases on reassignment.** | Added `UNIQUE (teacher_id, weekday, period_no)` check during timetable assignment and automatic reassignment of open cases to the department's Head Teacher when a teacher is moved or disabled. | `FR33`, `F7`, `V6`, `V8` |
| **FIX-06** | **Bounded AI enhancement & realistic school governance rules.** | Integrated an optional, PII-stripped **AI Assist** module (`ai-assist`) for drafting follow-up action plans and translating natural-language search queries, alongside explicit Egyptian school attendance/grading policies. | `Section 2.3`, `FR39`, `DD-17`, `F2`, `F3`, `F6`, `SD-06` |
| **FIX-07** | **Board diagram formatting & naming consistency.** | Added explicit **Legends (Keys)**, **bullet-point explanations**, **Draw.io links**, and **cropped Quality Attribute Visual Proofs** to all structural and behavioral views. | Sections 13 & 16 |

---

# Part I – Phase 1: Architecturally Significant Requirements (ASR) Report

## 2. System Overview & School Governance Model

### 2.1 Product Concept
DARB (دَرْب) is a web-based school workflow, student-progress, and student-support system built for teachers, head teachers, school administrators, and students. It consolidates daily attendance, assessment results, rolling student progress summaries, and accountable follow-up cases into a single modular platform.

Core flag detection in DARB uses **transparent, deterministic rules** (`AbsenceRule`, `LowScoreRule`, `ProgressDeclineRule`) so every alert is explainable with concrete evidence. To reduce administrative friction further, DARB provides a strictly **advisory, PII-stripped AI Assistant (`AI Assist`)** that helps staff draft follow-up action plans and translate natural-language filter queries—while teachers and head teachers retain 100% of decision-making authority.

### 2.2 School Structure Model
* **Organizational Hierarchy:** One school divided into academic **Departments** (e.g., Mathematics, Science, Languages). Each **Subject** belongs to one department. Each **Teacher** belongs to one department and teaches only subjects within that department.
* **Class Sections & Capacity:** A **Class Section** represents one subject taught to one student group by one teacher, capped at **at most 30 enrolled students**.
* **Timetable & Attendance Granularity:** The school week runs **Sunday to Thursday**, up to **8 periods per day** (`Africa/Cairo` timezone). Attendance is recorded **per section, per date, per period**.
* **Role Boundaries:** A **Head Teacher** oversees one department. The **Admin** manages school-wide accounts, passwords, departments, subjects, sections, timetables, and enrollments, but cannot record attendance or edit grades (separation of duties). **Students** access a read-only portal (`/me/...`) displaying only their own attendance, published results, and progress summary.

### 2.3 Realistic School Policies & Operational Standards
To reflect authentic school governance, DARB enforces the following operational policies on the server:
1. **Attendance Classification & Punctuality Standard:**
   * `Present`: Student attended on time.
   * `Absent`: Unexcused absence; counts directly toward the `AbsenceRule` threshold.
   * `Late`: Student arrived $>10$ minutes after period start; does not trigger an immediate absence flag, but **3 `Late` records** display a punctuality advisory on the student's progress card.
   * `Excused`: Verified medical or administrative excuse; excluded from absence penalty counts.
2. **Attendance Edit-Window & Lock Policy:**
   * Teachers may record or correct attendance within **7 calendar days** of the session date. After 7 days, records lock automatically; only the department's **Head Teacher** may apply post-window corrections with a mandatory audit reason ($\ge 10$ characters).
3. **Assessment Publication & Grade Integrity Standard:**
   * Assessments start in `Draft` status while scores are entered. Students only view scores once the teacher explicitly clicks **Publish** (`published_at IS NOT NULL`). Any post-publication score edit requires a mandatory reason and is recorded in `AUDIT_LOGS`.
4. **Centralized Admin Credential & Account Governance:**
   * Users do not self-reset passwords or alter account profile identifiers. All password resets and account modifications are performed by the **Admin**, which immediately revokes active login sessions and logs the administrative action.
5. **Non-Diagnostic Support Standard:**
   * Every support flag displays its exact rule, date window, threshold, observed count, and underlying records alongside an explicit notice: *"Advisory indicator based on school rules—not an academic or clinical diagnosis."*

---

## 3. Stakeholders and Their Concerns

### 3.1 Stakeholder List

| Stakeholder | Role in the System | Primary Concerns |
| --- | --- | --- |
| **Teachers** | Primary operational users | Fast attendance entry ($\le 2$ min), accurate score entry, clear inline errors, simple interactive visuals, actionable follow-up drafts |
| **Head Teachers** | Oversight of one department | Reliable department summaries, explainable flags, overdue case visibility, post-7-day correction authority, CSV exports |
| **Students** | Limited end users | Strict privacy, clear progress & published grade views, zero exposure of staff-only notes or internal flags |
| **Admin (in-app role)** | Whole-school setup & account custodian | Centralized password resets, account lifecycle management, clash-free timetables, complete audit trail |
| **School Administration** | Policy & governance owner | Enforcement of school attendance/grading rules, separation of duties, low operational overhead |
| **Demo Operator** | Technical operations | Fast health checks, deterministic database reset/reseed, graceful handling of external AI or DB outages |
| **Professor & TA** | Academic & technical evaluators | Traceable ASRs, complete ADD iterations, accurate UML/C&C/Deployment/Sequence views, working system proof |
| **Development Team** | Builders and maintainers | Clean modular boundaries, shared Zod/OpenAPI contracts, fast automated test suite, reproducible setup |

### 3.2 Stakeholder Concerns Matrix

| Concern | Architectural or Design Response | Verification Method |
| --- | --- | --- |
| Teachers need rapid attendance entry | Roster grid with default `Present`, `Mark all present`, interactive status pills, single bulk `PUT` | Timed usability task (median $\le 2$ min for 30 students) |
| Staff need accurate progress & reports | Server-side SQL aggregations, rolling trend rules, validated DB constraints | Compare summaries against deterministic synthetic fixtures |
| Head teachers need transparent flags | Pure-function `SupportRule` strategy with explicit evidence drawer + optional AI action-plan draft | Verify flags against manual boundary examples |
| Account & password changes must be controlled | Admin-only user mutation & password reset endpoints with session revocation and audit logging | API role-matrix tests and audit table inspection |
| Student records must remain private | Server-side RBAC + SQL scope injection + `/me` endpoints + PII stripping before AI calls | Cross-student/cross-department negative API tests (0 leaks) |
| External AI outages must not break workflows | Isolated `ai-assist` module with 3 s timeout and graceful UI fallback | Simulated AI timeout/500 test during case review |
| Prototype must be reproducible & verifiable | Knex migrations, deterministic seed script, `darb_test` schema, one-command `npm test` | Clean-machine setup and CI pipeline execution |

---

## 4. Business Goals and Constraints

### 4.1 Business Goals

| ID | Business Goal | Measurable Success Criterion |
| --- | --- | --- |
| **BG01** | Reduce repetitive classroom administration | Record attendance for a 30-student section in $\le 2$ minutes in a usability test |
| **BG02** | Improve visibility of student progress & support needs | Identify flagged students and inspect underlying evidence within $\le 3$ interactions from the dashboard |
| **BG03** | Enforce school record consistency & governance | 100% of attendance, score, capacity, and timetable rules enforced by server validation and MySQL constraints |
| **BG04** | Ensure accountable follow-up case management | Every follow-up case tracks owner, status (`Open`, `InProgress`, `Closed`, `Cancelled`), due date, and mandatory closing/cancellation note |
| **BG05** | Deliver an intuitive, approachable user experience | $\ge 4$ of 5 first-time usability testers complete core tasks unaided with average SUS score $\ge 68$ |
| **BG06** | Keep future rule & UI changes low-cost | Adding a new support rule or UI visual widget requires touching $\le 1$ backend module without altering core storage |
| **BG07** | Demonstrate rigorous software architecture | Deliver complete Phase 1–3 documentation, Draw.io diagrams, QA visual proofs, working software, and specialist review |
| **BG08** | Protect student privacy & credential security | 0 unauthorized data leaks across all cross-role/scope tests; 0 plaintext passwords or PII leaks to external APIs |

### 4.2 Project Constraints

| Constraint | Description | Design Implication |
| --- | --- | --- |
| **Team & Timeline** | 4 undergraduate engineers across a semester schedule | Modular monolith with clear folder/API contracts so all 4 members build in parallel |
| **Fixed Stack** | React (SPA), Node.js (Express), MySQL 8.4 | Use Knex + `mysql2` for explicit SQL control; avoid heavy ORMs or microservice infrastructure |
| **Zero Budget** | No paid hosting, queues, or proprietary databases | Local/self-hosted deployment, GitHub Actions CI, free-tier OpenAI-compatible LLM endpoint with fallback |
| **School Scale** | Single school, $\le 30$ students/section, 5,000-student RTC benchmark | Indexed SQL queries and pagination ($\le 50$/page) without distributed caching or clusters |
| **Calendar & Locale** | Egyptian school calendar (`Africa/Cairo`), Sunday–Thursday, 8 periods | Injectable `Clock` interface and `DATE` columns for deterministic date-window testing |

---

## 5. Functional Requirements

Priority **P0** = essential core workflow; **P1** = important operational and governance capabilities.

### 5.1 Authentication, Authorization & Account Governance
| ID | Functional Requirement | Priority |
| --- | --- | --- |
| **FR01** | The system shall authenticate users with valid credentials (`bcrypt` hash check) and throttle repeated failures. | P0 |
| **FR02** | The system shall allow authenticated users to sign out, immediately revoking their database session. | P0 |
| **FR03** | The system shall enforce four roles (`Admin`, `Head Teacher`, `Teacher`, `Student`) and organizational scope on the server. | P0 |
| **FR04** | The system shall display permitted profile information for the authenticated user (`/auth/me`). | P1 |
| **FR32** | The **Admin** shall create accounts, update user details, disable accounts, and reset passwords (revoking active sessions and requiring Admin mediation for all account changes). The acting Admin and last active Admin cannot be disabled. | P0 |

### 5.2 Academic Structure, Sections & Students
| ID | Functional Requirement | Priority |
| --- | --- | --- |
| **FR05** | Teachers view only their assigned sections; Head Teachers view their department's sections; Admin views all sections. | P0 |
| **FR06** | The system shall display the enrolled student roster ($\le 30$ students) for an authorized section. | P0 |
| **FR07** | Authorized staff shall search students by code or name within their permitted scope (or via AI natural-language filter translation). | P1 |
| **FR08** | The system shall display authorized student details, attendance history, assessment scores, and longitudinal progress trends. | P0 |
| **FR33** | The Admin shall manage departments, subjects, sections, timetables, and enrollments—enforcing the 30-student cap and preventing both student and teacher timetable clashes. | P0 |

### 5.3 Attendance Management
| ID | Functional Requirement | Priority |
| --- | --- | --- |
| **FR09** | An authorized teacher shall open an attendance session for a scheduled section, date, and period (`FR37`). | P0 |
| **FR10** | The teacher shall mark students as `Present`, `Absent`, `Late`, or `Excused` using a single-screen roster grid. | P0 |
| **FR11** | The system shall save the full section roster atomically in one idempotent transaction and report row-level validation errors. | P0 |
| **FR12** | Authorized staff shall correct an attendance entry with a mandatory reason (Teachers within 7 days; Head Teachers without time limit). | P1 |
| **FR13** | Authorized staff shall view paginated attendance history filtered by student, section, status, and date range. | P0 |
| **FR37** | Attendance sessions shall only be opened for a valid scheduled timetable slot (or Admin-added make-up slot). | P0 |

### 5.4 Assessment & Progress Management
| ID | Functional Requirement | Priority |
| --- | --- | --- |
| **FR14** | An authorized teacher shall create an assessment (Draft) and delete it if unpublished and ungraded (`FR38`). | P0 |
| **FR15** | A teacher shall enter or update student scores (`0 <= value <= maxScore`) in a transactional batch. | P0 |
| **FR16** | The system shall compute class averages, per-student progress summaries (attendance %, grade average, trend direction), and punctuality advisories (3 `Late` marks). | P1 |
| **FR34** | A teacher shall publish an assessment; students see only published results, and post-publish edits require an audit reason. | P0 |

### 5.5 Student Support, Follow-Up & AI Assist
| ID | Functional Requirement | Priority |
| --- | --- | --- |
| **FR17** | The system shall evaluate transparent rules (`AbsenceRule`, `LowScoreRule`, `ProgressDeclineRule`) to flag students needing support. | P0 |
| **FR18** | Every flag shall display its rule name, date window, threshold, observed metric, and underlying evidence records (never as a diagnosis). | P0 |
| **FR19** | Authorized staff shall create a follow-up case (from a flag or manually) with student, reason, owner, and next action due date. | P0 |
| **FR20** | Authorized staff shall transition cases across `Open`, `InProgress`, `Closed`, and `Cancelled`; closing or cancelling requires a non-blank note. | P0 |
| **FR31** | Authorized staff shall dismiss a support flag with a reason (and optional snooze date) or undo a dismissal; a dismissed flag resurfaces if the observed metric worsens. | P0 |
| **FR36** | Rule parameters shall support Admin global defaults, Head Teacher per-department overrides, and rule enable/disable toggles. | P1 |
| **FR39** | *(AI Assist)* Authorized staff may optionally generate PII-stripped follow-up action drafts or translate natural-language filter queries into structured search parameters, with graceful fallback if the AI service is unavailable. | P1 |

### 5.6 Dashboards, Reporting, Cancellation & Operations
| ID | Functional Requirement | Priority |
| --- | --- | --- |
| **FR22** | Head-teacher dashboard shall display aggregate department counts, top flags per rule, open/overdue cases, and interactive progress visuals. | P0 |
| **FR23** | Teacher dashboard shall display assigned sections, today's schedule, recent sessions, and assigned follow-up tasks. | P0 |
| **FR24** | Students shall view only their own attendance history, published results, and visual progress summary (`/me/...`). | P0 |
| **FR25** | Authorized staff shall filter records by section, date range, status, and owner via server-side SQL queries. | P1 |
| **FR26** | Authorized staff shall export scope-filtered records to CSV (capped at 10,000 rows, formula-sanitized, and audited). | P1 |
| **FR27 / FR35** | The system shall record immutable audit entries in the same transaction as every critical mutation, viewable and filterable by the Admin. | P0 |
| **FR28 / FR29** | The UI shall display field-level validation errors within 200 ms, distinct loading/empty/success/error states, and familiar, accessible interactive visuals. | P0 |
| **FR30 / FR38** | The system shall support request/export cancellation (`AbortController` + query kill) and a documented CLI command to reset/reseed synthetic data. | P1 |

---

## 6. Quality Attributes and Measurable Non-Functional Stories

### 6.0 Reference Test Conditions (RTC)
* **Dataset:** Deterministic synthetic seed: 5,000 students enrolled in 6 sections each (1,000 sections of 30 students), 30 school days ($\approx 30,000$ sessions, $900,000$ attendance records, $120,000$ score records).
* **Load Profile:** 25 concurrent virtual users, 1 s think time, 30 s warm-up + 5-minute measurement window (worst of 3 runs reported) via `k6`.
* **Environment:** Baseline team laptop, Node.js LTS, MySQL 8.4 LTS, co-located API and DB.

### 6.1 Quality Attribute Stories Table

| Attribute | ID | Measurable Non-Functional Story & Target |
| --- | --- | --- |
| **Performance** | `PERF-01` | Section roster & recent history load at **P95 $\le 500\text{ ms}$**, **P99 $\le 1,000\text{ ms}$** (RTC); UI renders roster $\le 2\text{ s}$. |
| | `PERF-02` | Bulk save of 30 attendance records completes at **P95 $\le 800\text{ ms}$**, **P99 $\le 1,500\text{ ms}$**; `"Saving..."` feedback $\le 100\text{ ms}$. |
| | `PERF-03` | Dashboard loads at **P95 $\le 1,000\text{ ms}$** using **$\le 10$ SQL queries**, $\le 100$ rows/query, payload $\le 100\text{ KB}$. |
| | `PERF-04` | Paginated student search ($\le 50$ rows/page) completes at **P95 $\le 500\text{ ms}$** using MySQL indexes (no full table scan). |
| | `PERF-05` | Requests abort cleanly at $10\text{ s}$ (or on user Cancel click), freeing DB resources and showing a Retry state. |
| **Usability** | `USE-01` | $\ge 4$ of 5 first-time teachers complete 3 core tasks unaided; average **SUS score $\ge 68$**. |
| | `USE-02` | Single-screen roster grid with `"Mark all present"` and interactive pills achieves median completion **$\le 120\text{ s}$** for 30 students. |
| | `USE-03` | Field-level validation messages appear beside inputs within **$\le 200\text{ ms}$** in 100% of $\ge 10$ invalid test cases. |
| | `USE-04` | 5 of 5 testers accurately explain a support flag from the slide-over evidence panel within **$\le 3$ clicks** from the dashboard. |
| | `USE-05` | Student portal exposes **0 staff-only fields/controls**; $\ge 4$ of 5 students view their progress & latest grades in $\le 3$ clicks. |
| **Availability** | `AVL-01` | 100% of simulated failures (HTTP 500, DB down, AI timeout) display a clear error/fallback state within $10\text{ s}$—never a fake empty state. |
| | `AVL-02` | `GET /health` responds in **$\le 200\text{ ms}$** (HTTP 200 healthy, HTTP 503 with component breakdown when DB is unreachable). |
| | `AVL-03` | 100% of failed attendance saves preserve all unsaved user inputs in the grid (0 lost entries) and offer Retry. |
| | `AVL-04` | Documented restart, reset, and reseed procedure completes in **$\le 5\text{ min}$** by a teammate who did not write it. |
| | `AVL-05` | API returns HTTP 503 within $\le 5\text{ s}$ when DB is down and reconnects automatically within **$\le 30\text{ s}$** after DB recovery. |
| **Security** | `SEC-01` | 100% of routes declare RBAC permissions in the route registry; 0 unprotected endpoints (verified by automated route enumeration). |
| | `SEC-02` | $\ge 20$ cross-section and $\ge 10$ cross-department API tests are 100% rejected (HTTP 404/403) with 0 rows modified. |
| | `SEC-03` | $\ge 10$ cross-student API tests are 100% rejected; student endpoints derive identity solely from the verified JWT (`sub`). |
| | `SEC-04` | Passwords hashed with `bcrypt` (cost $\ge 10$); 0 plaintext secrets; 5 failed logins in 15 min trigger HTTP 429; Admin resets revoke active sessions. |
| | `SEC-05` | 100% of audited mutations write an `AUDIT_LOGS` row in the **same DB transaction**; AI Assist strips all student PII before external calls. |
| **Modifiability** | `MOD-01` | Feature changes touch **1 module directory** + tests; CI dependency check enforces acyclic module boundaries (`0` violations). |
| | `MOD-02` | 100% of endpoints validate input via shared Zod schemas; adding a new endpoint requires $\le 1$ schema file. |
| | `MOD-03` | Adding or tuning a `SupportRule` takes $\le 30\text{ min}$ in `support` without modifying `attendance` or `assessment` persistence. |
| | `MOD-04` | One CLI command builds the full schema from an empty DB in **$\le 60\text{ s}$** with reversible `up`/`down` migrations. |
| | `MOD-05` | 100% of endpoints conform to the OpenAPI specification and uniform `{data, meta}` / `{error}` envelope. |
| **Scalability** | `SCL-01` | 0 unbounded list endpoints; default page size 25, hard cap 50 (HTTP 400 if exceeded). |
| | `SCL-02` | 100% of search and export filters execute as parameterized SQL `WHERE` clauses (0 client-side filtering of full tables). |
| | `SCL-03` | Stateless Node.js API (DB-backed sessions); requests load-balanced across 2 API processes succeed in 100% of runs. |
| | `SCL-04` | All 10 critical queries (`Q1`–`Q10`) use covering/composite indexes in MySQL `EXPLAIN` (`type != ALL`). |
| | `SCL-05` | Doubling dataset from 5,000 to 10,000 students increases dashboard P95 by **$\le 50\%$** (staying $\le 1,500\text{ ms}$). |
| **Testability** | `TST-01` | `SupportRule` implementations are pure functions (0 DB/HTTP imports) with $\ge 90\%$ branch coverage, executing in **$\le 5\text{ s}$**. |
| | `TST-02` | Integration tests run against isolated `darb_test` schema guarded by env-name assertion (0 writes to `darb`). |
| | `TST-03` | Deterministic seed produces identical SHA-256 table checksums across machines in **$\le 120\text{ s}$**. |
| | `TST-04` | Automated RBAC matrix suite (`4 roles × all endpoints`) runs on every push and blocks merge on any failure. |
| | `TST-05` | Single command (`npm test`) executes unit, contract, and integration suites on a clean checkout in **$\le 3\text{ min}$**. |
| **Reliability** | `REL-01` | Fault injection at record 1, 15, or 30 of a bulk save leaves 0 partial attendance or audit rows (`ROLLBACK` verified). |
| | `REL-02` | `UNIQUE (session_id, student_id)` and optimistic `version` prevent duplicate rows across 100 concurrent retries. |
| | `REL-03` | 100% of $\ge 10$ invalid payloads (out-of-range score, non-enrolled student, double-booked teacher) return 4xx with 0 DB writes. |
| | `REL-04` | UI displays `"Saved"` only upon `HTTP 200`; simulated `HTTP 500` or timeout never triggers false confirmation. |
| | `REL-05` | Closing or cancelling a follow-up case without a non-blank note is rejected (HTTP 422 + DB `CHECK` constraint). |

---

## 7. Utility Tree

Format: `Quality Attribute → Refinement → Leaf Scenario (Importance, Difficulty)` where `H = High`, `M = Medium`, `L = Low`.

```mermaid
flowchart LR
  U["UTILITY"]
  U --> PER["PERFORMANCE"]
  U --> USA["USABILITY"]
  U --> AVA["AVAILABILITY"]
  U --> SEC["SECURITY"]
  U --> MOD["MODIFIABILITY"]
  U --> SCA["SCALABILITY"]
  U --> TES["TESTABILITY"]
  U --> REL["RELIABILITY"]

  PER --> P1["UT-PER-01 Bulk Save Latency<br/>30-student attendance PUT: P95 <= 800 ms (H, M)"]
  PER --> P2["UT-PER-02 Roster & History Read<br/>Paginated read: P95 <= 500 ms (H, M)"]
  PER --> P3["UT-PER-03 Dashboard Aggregation<br/>P95 <= 1,000 ms, <= 10 SQL queries (H, M)"]

  USA --> US1["UT-USA-01 Rapid Task Completion<br/>4/5 teachers mark 30 students <= 2 min, SUS >= 68 (H, M)"]
  USA --> US2["UT-USA-02 Explainability & Visual Clarity<br/>5/5 testers explain flag evidence + progress trend (H, M)"]

  AVA --> A1["UT-AVA-01 Graceful Failure & Cancel<br/>Error/fallback <= 10 s, AbortController cancel, 0 lost inputs (M, M)"]
  AVA --> A2["UT-AVA-02 Demo Readiness & Recovery<br/>/health <= 200 ms, DB reconnect <= 30 s, reset <= 5 min (H, L)"]

  SEC --> S1["UT-SEC-01 Student Privacy & PII Guard<br/>10 cross-student tests, 0 leaks, 0 PII to AI (H, H)"]
  SEC --> S2["UT-SEC-02 Section & Department Scope<br/>20 section + 10 dept negative tests, 0 leaks (H, H)"]
  SEC --> S3["UT-SEC-03 Admin Credential & Audit Control<br/>100% audited, bcrypt >= 10, session revoke on reset (H, M)"]
  SEC --> S4["UT-SEC-04 Scope-Aware CSV Export<br/>10 export tests, 0 out-of-scope rows, formula neutralized (M, M)"]

  MOD --> M1["UT-MOD-01 Rule & AI Isolation<br/>Add/tune rule <= 30 min in 1 module; AI isolated (M, M)"]
  MOD --> M2["UT-MOD-02 Reproducible Migrations<br/>Empty DB to full schema in 1 command <= 60 s (M, L)"]
  MOD --> M3["UT-MOD-03 OpenAPI Contract Evolution<br/>Response field update in 1 PR with contract tests (M, L)"]

  SCA --> C1["UT-SCA-01 Bounded Queries & Doubling<br/>Page size <= 50; 2x data keeps dashboard P95 <= 1.5x (M, M)"]
  SCA --> C2["UT-SCA-02 Indexed Access Paths<br/>Top 10 queries show index use in EXPLAIN (M, L)"]

  TES --> T1["UT-TES-01 Automated Regression Suite<br/>npm test runs unit + RBAC + rollback tests <= 3 min (H, M)"]
  TES --> T2["UT-TES-02 Deterministic Fixtures & Clock<br/>Seed twice gives identical checksum; Clock injected (H, L)"]

  REL --> R1["UT-REL-01 Atomic Transaction Rollback<br/>Forced failure at row 1/15/30 leaves 0 partial writes (H, H)"]
  REL --> R2["UT-REL-02 Idempotency & Case Integrity<br/>100 duplicate PUTs = 1 row; Close/Cancel requires note (H, M)"]
```

---

## 8. Detailed Quality Attribute Scenarios

Each scenario specifies all six SEI Bass et al. parts (*Source, Stimulus, Artifact, Environment, Response, Response Measure*).

| ID & Attribute | Source & Stimulus | Artifact & Environment | Response & Response Measure |
| --- | --- | --- | --- |
| **AS-01** *(Performance)* | **Teacher** opens an assigned section roster and recent history | React roster page, Express endpoints, indexed MySQL tables under RTC (25 users) | Authenticates, applies section scope in SQL, returns paginated roster. **Measure:** API P95 $\le 500\text{ ms}$, P99 $\le 1,000\text{ ms}$; UI render $\le 2\text{ s}$. |
| **AS-02** *(Usability)* | **First-time teacher** records attendance for 30 students and views progress | Attendance roster grid, interactive pills, `Mark all present`, progress bars in laptop viewport | Teacher marks exceptions and saves with immediate visual feedback. **Measure:** $\ge 4/5$ testers finish unaided; median time $\le 120\text{ s}$; SUS $\ge 68$. |
| **AS-03** *(Availability)* | **User or Operator** encounters DB outage, AI timeout, or clicks Cancel on slow export | `/health`, Express error handler, `AbortController`, connection pool during demo | UI shows explicit error/fallback (never empty state); pool auto-reconnects; Cancel kills query. **Measure:** `/health` $\le 200\text{ ms}$; reconnect $\le 30\text{ s}$; restore $\le 5\text{ min}$. |
| **AS-04** *(Security)* | **Authenticated student** alters URL/query parameters to inspect another student | Auth middleware, `/me/*` routes, allowlist DTOs in normal operation | Server derives ID solely from JWT `sub`, rejects unknown params (422) or staff routes (403). **Measure:** $\ge 10$ negative tests, 100% denied, 0 leaked fields. |
| **AS-05** *(Security)* | **Teacher or Head Teacher** sends direct API calls targeting another section/department | `AccessPolicy`, `Scope`, SQL `WHERE` filters in normal operation | Scope enforced inside SQL before data retrieval; out-of-scope IDs return 404. **Measure:** $\ge 20$ section + $\ge 10$ dept tests, 100% rejected, 0 rows altered. |
| **AS-06** *(Modifiability)* | **Developer** adds a new support rule (`ProgressDeclineRule`) or adjusts a threshold | `support` module (`SupportRule` interface) and unit tests during development | New rule class registered in `support` without modifying `attendance` or `assessment`. **Measure:** Completed in $\le 30\text{ min}$, 1 module directory touched, all tests green. |
| **AS-07** *(Scalability)* | **Staff user** searches students or filters attendance in a 5,000–10,000 student dataset | Search/History API, MySQL composite indexes under RTC | Paginated SQL `WHERE` query uses index (`EXPLAIN`). **Measure:** Page $\le 50$; search P95 $\le 500\text{ ms}$; doubling data to 10,000 keeps dashboard P95 $\le 1.5\times$. |
| **AS-08** *(Testability)* | **Developer** pushes code changes affecting rules, RBAC, or attendance transactions | Jest unit/integration suite, `darb_test` schema, injected `Clock`, GitHub Actions CI | Deterministic suite runs pure rule tests, RBAC matrix, and fault-injected rollbacks. **Measure:** `npm test` completes in $\le 3\text{ min}$; $\ge 90\%$ branch coverage on rules. |
| **AS-09** *(Reliability)* | **Teacher** submits a 30-student attendance save when a DB error occurs at row $k$ | `AttendanceService`, `TransactionManager`, `ATTENDANCE_RECORDS`, `AUDIT_LOGS` | Transaction rolls back completely; UI keeps form inputs and displays `"Not saved"`. **Measure:** Forced failure at $k \in \{1, 15, 30\}$ leaves 0 partial rows; 0 lost UI entries. |
| **AS-10** *(Reliability)* | **Teacher or browser** double-clicks Save or retries after network lag | `PUT /attendance`, row lock (`SELECT FOR UPDATE`), `version`, unique keys | Identical retry returns `200` (0 diff); stale concurrent edit returns `409 Conflict`. **Measure:** 100 concurrent/duplicate submissions produce exact 1 row per student/session. |
| **AS-11** *(Usability)* | **Head Teacher** inspects a support flag and optionally generates an AI action draft | Slide-over flag evidence drawer, `SupportService`, `AIAssistService` | Displays rule, window, threshold, evidence records, non-diagnosis notice, and optional AI draft. **Measure:** $5/5$ testers explain flag accurately; AI timeout falls back cleanly in $\le 3\text{ s}$. |
| **AS-12** *(Modifiability)* | **Frontend & Backend devs** add a field (e.g., rolling progress trend) to student summary | Zod schema, OpenAPI spec, `AssessmentService`, React progress card | Coordinated via shared schema and contract test without breaking other modules. **Measure:** Merged in 1 PR with passing OpenAPI contract tests. |
| **AS-13** *(Performance)* | **25 Teachers** concurrently submit 30-student bulk attendance saves | Bulk `PUT` endpoint, multi-row `INSERT ... ON DUPLICATE KEY UPDATE` under RTC | Single transaction validates, locks, upserts changes, and writes audit rows. **Measure:** API P95 $\le 800\text{ ms}$, P99 $\le 1,500\text{ ms}$; `"Saving..."` $\le 100\text{ ms}$. |
| **AS-14** *(Performance)* | **Head Teacher** opens the department dashboard with progress & flag widgets | `/dashboard/department`, `Reporting`, aggregate SQL queries under RTC | Executes $\le 10$ bounded aggregate/top-10 queries; each widget handles errors independently. **Measure:** P95 $\le 1,000\text{ ms}$; payload $\le 100\text{ KB}$; $\le 10$ SQL queries. |
| **AS-15** *(Security)* | **Admin** resets a user's password or edits a score; attacker inspects DB dump | `AccountsService`, `AuditService`, `SESSIONS`, `USERS` | Password hashed (`bcrypt >= 10`), active sessions revoked immediately, audit row committed atomically. **Measure:** 100% audited; 0 plaintext passwords; 5 bad logins $\rightarrow$ HTTP 429. |
| **AS-16** *(Security)* | **Staff user** exports filtered records to CSV (or clicks Cancel mid-export) | `ExportService`, SQL scope, CSV sanitizer, `AbortController` | SQL applies scope before read; cells starting with `=,+,-,@` escaped; audited before stream. **Measure:** $\ge 10$ scope tests = 0 leaks; 5,000 rows $\le 5\text{ s}$; cap 10,000 rows. |
| **AS-17** *(Testability/Ops)* | **New teammate or Demo Operator** clones repo or resets demo state | `.env.example`, Knex migrations, deterministic seed script, `/health` | Single-command migrate + seed builds identical DB state across machines. **Measure:** Fresh setup $\le 15\text{ min}$; reset/reseed $\le 5\text{ min}$; identical SHA-256 checksum. |

---

## 9. Architecturally Significant Requirements (ASRs)

| ID | Requirement & Traceability | Importance | Architectural Impact |
| --- | --- | --- | --- |
| **ASR01** | **Server-side RBAC & SQL Organizational Scope** (`FR03, FR05, FR24, FR33; AS-04, AS-05`) | Very High | Centralizes authentication and `Scope` generation in `access`, injecting scope predicates directly into SQL queries and isolating students to `/me/*`. |
| **ASR02** | **Atomic Bulk Writes, Optimistic Concurrency & Cancellation** (`FR09–FR12, FR38; AS-09, AS-10, AS-13`) | Very High | Requires single-transaction unit-of-work, `SELECT FOR UPDATE`, `version` columns, composite foreign keys, and `AbortController` / `KILL QUERY` cancellation. |
| **ASR03** | **Bounded Reads, Aggregate Dashboards & Longitudinal Progress** (`FR06–FR08, FR16, FR22; AS-01, AS-07, AS-14`) | High | Drives composite MySQL indexes (`Q1`–`Q10`), strict pagination ($\le 50$), $\le 10$-query dashboard budgets, and rolling progress calculations. |
| **ASR04** | **Transparent Rule Engine & Isolated Advisory AI Assist** (`FR17–FR20, FR31, FR36, FR39; AS-06, AS-11`) | High | Separates pure-function `SupportRule` strategies from persistence and isolates external LLM calls in `ai-assist` with PII stripping and timeouts. |
| **ASR05** | **Reproducible Schema, Deterministic Fixtures & Automated Verification** (`FR30; AS-08, AS-17`) | High | Requires Knex `up`/`down` migrations, seeded RNG fixtures, isolated `darb_test` schema, and injectable `Clock`/`IdGenerator`. |
| **ASR06** | **Admin-Mediated Credential Governance & Transactional Audit Log** (`FR01, FR27, FR32, FR35; AS-15`) | Very High | Centralizes password resets and account updates in Admin workflows with immediate session revocation and atomic `AUDIT_LOGS` writes. |
| **ASR07** | **Low-Friction Interactive UI & Accessible Motion** (`FR10, FR28, FR29; AS-02`) | High | Shapes the single-page roster grid, inline Zod validation ($\le 200\text{ ms}$), slide-over drawers, and GPU-accelerated progress visuals. |
| **ASR08** | **Scope-Aware Filtering & Sanitized CSV Export** (`FR25, FR26; AS-07, AS-16`) | High | Enforces SQL-level filtering, 10,000-row export caps, spreadsheet formula neutralization, and pre-release audit logging. |
| **ASR09** | **Graceful Degradation & Truthful UI States** (`FR29; AS-03`) | Medium–High | Requires `/health` diagnostics, connection pool timeouts, widget-level error boundaries, and separation of error vs. empty states. |
| **ASR10** | **Acyclic Modular Monolith** (`MOD-01, MOD-02, MOD-05; AS-06, AS-12`) | High | Enforces clean internal module boundaries and shared OpenAPI/Zod contracts without microservice deployment overhead. |

---

# Part II – Phase 2: Designing an Architecture (Attribute-Driven Design)

## 10. How ADD is Applied & Unified Glossary

Attribute-Driven Design (ADD) refines DARB across **seven structured iterations** (Section 12), mapping every ASR to concrete architectural elements, patterns, and tactics drawn from Bass et al. (*Software Architecture in Practice*: Ch. 5 Availability, Ch. 7 Modifiability, Ch. 8 Performance, Ch. 9 Security, Ch. 10 Testability, and Ch. 11 Usability).

### 10.1 Master Component & Module Glossary (Consistent Across All Diagrams)

| Runtime C&C Component | Internal Code Modules | Deployment Node | Responsibility |
| --- | --- | --- | --- |
| **Web SPA** | `pages`, `components`, `motion-ui`, `api-client`, `auth-state` | Node 1: Client Browser | React UI, interactive roster/progress visuals, `AbortController`, in-memory JWT |
| **HTTP Pipeline** | `http` (`routes`, `controllers`, `middleware`), `health`, `static` | Node 2: App Host (Node.js) | `requestId`, rate limit, JWT auth, RBAC guard, Zod validation, error envelope |
| **Identity** | `auth`, `accounts` | Node 2: App Host (Node.js) | Login throttling, bcrypt verification, DB sessions, Admin user/password resets |
| **Academic & Access** | `academic`, `access` (`policy`, `scope`) | Node 2: App Host (Node.js) | Departments, subjects, sections, timetables, enrollments, SQL `Scope` builder |
| **Attendance** | `attendance` | Node 2: App Host (Node.js) | Scheduled session lookup, transactional bulk `PUT`, 7-day edit window & corrections |
| **Assessment & Progress** | `assessment`, `progress` | Node 2: App Host (Node.js) | Draft/publish assessments, batch scores, class averages, student progress trends |
| **Support & Follow-Up** | `support`, `followup` | Node 2: App Host (Node.js) | Pure `SupportRule` strategies, flag evidence, dismissals, case lifecycle (`Open`–`Cancelled`) |
| **AI Assist** | `ai-assist` | Node 2: App Host (Node.js) | PII-stripped follow-up action drafting & NL-to-filter translation (3 s timeout) |
| **Reporting** | `dashboard`, `export` | Node 2: App Host (Node.js) | Aggregate role dashboards ($\le 10$ SQL queries), sanitized & cancellable CSV exports |
| **Audit** | `audit` | Node 2: App Host (Node.js) | Transactional append-only `AUDIT_LOGS` writer and Admin filterable log viewer |
| **Data Access** | `repositories`, `tx-manager`, `pool` | Node 2: App Host (Node.js) | Knex query builders, unit-of-work transactions, `mysql2` pool (max 10), query kill |
| **MySQL** | `darb`, `darb_test` | Node 3: DB Server | Relational persistence, composite FKs, unique keys, `CHECK` constraints, indexes |
| **External LLM API** | `llm-gateway` (HTTPS) | Node 4: External Cloud | Optional OpenAI-compatible inference endpoint for advisory text/filter parsing |
| **Ops & CI** | `migrate`, `seed`, `reset`, `ci-runner` | Node 2 / Node 5: GitHub | CLI schema/fixture management and automated GitHub Actions verification |

---

## 11. Architectural Drivers and Key Decisions

### 11.1 Architectural Drivers Summary
* **Primary Drivers:** `ASR01` (RBAC + SQL Scope), `ASR02` (Atomic Attendance & Cancellation), `ASR03` (Bounded Reads & Progress Tracking), `ASR04` (Transparent Rules + Isolated AI Assist), `ASR06` (Admin Credential Governance & Audit).
* **Secondary Drivers:** `ASR05` (Reproducibility & Testability), `ASR07` (Interactive Usability), `ASR08` (Safe CSV Export), `ASR09` (Graceful Degradation), `ASR10` (Modular Monolith).

### 11.2 Key Design Decisions (`DD-01` to `DD-17`)

| ID | Decision | Rationale & Impact |
| --- | --- | --- |
| **DD-01** | **Layered Modular Monolith** | Delivers strict module isolation (`MOD-01`) with single-process ACID transactions and zero microservice deployment overhead for a 4-person team. |
| **DD-02** | **Single-Module Table Ownership** | Every table has one owning module for writes, keeping schema evolution and invariant enforcement localized. |
| **DD-03** | **Controlled Read-Model Joins** | `support`, `progress`, `dashboard`, and `export` may execute read-only SQL joins across owned tables to satisfy `PERF-03` ($\le 10$ queries), guarded by contract tests. |
| **DD-04** | **Knex + `mysql2` + Shared Zod Schemas** | Provides explicit SQL index/lock control (`FOR UPDATE`) and unified request validation (`MOD-02`) across frontend and backend. |
| **DD-05** | **15-min JWT + DB-Backed Refresh Cookie** | Each request validates the active session row; logout or Admin password reset revokes the session immediately (`SEC-04`) without in-memory state (`SCL-03`). |
| **DD-06** | **SQL-Injected Organizational Scope** | `AccessPolicy.scopeFor(actor)` appends `WHERE` predicates directly to queries so out-of-scope records are never fetched; out-of-scope IDs return `404`. |
| **DD-07** | **Token-Derived Student Endpoints (`/me/*`)** | Student routes never accept a `studentId` parameter, eliminating IDOR/parameter tampering (`AS-04`). |
| **DD-08** | **Idempotent Full-State Attendance `PUT`** | Locks the session row (`FOR UPDATE`), computes row diffs, writes only changes, and increments `version` (`200` on empty diff, `409` on stale version). |
| **DD-09** | **Same-Transaction Audit Logging** | `AuditService.record(tx, ...)` runs inside the business transaction; if the mutation rolls back, no orphan audit log exists (`SEC-05`). |
| **DD-10** | **On-Demand Flags + Longitudinal Progress** | Support flags (`AbsenceRule`, `LowScoreRule`, `ProgressDeclineRule`) are computed dynamically with stored dismissals (`observed_at_dismissal`), while `/me/progress` aggregates rolling attendance and grade trends. |
| **DD-11** | **Hierarchical Rule Configuration** | Default thresholds live in pure rule classes and can be overridden globally (Admin) or per department (Head Teacher) in `SUPPORT_RULE_SETTINGS`. |
| **DD-12** | **Aggregate-Only Dashboards ($\le 10$ Queries)** | Dashboards return SQL counts and top-10 lists per rule; each UI widget manages its own error/loading state independently (`AVL-01`). |
| **DD-13** | **Capped, Formula-Sanitized CSV Exports** | Exports enforce SQL scope, cap output at 10,000 rows, prefix dangerous leading characters (`=,+,-,@`) with `'`, and write an audit row before streaming. |
| **DD-14** | **Injected `Clock` & `IdGenerator`** | Decouples business logic from wall-clock time, making 7-day edit windows, 14-day absence windows, and snooze dates deterministically testable (`TST-01`). |
| **DD-15** | **Admin-Only Credential & Account Control** | Users cannot self-reset passwords; the Admin resets credentials and updates user profiles (`FR32`), revoking active sessions and reassigning open cases if a teacher is moved/disabled. |
| **DD-16** | **Cooperative Cancellation (`AbortController` + `KILL QUERY`)** | Aborting a slow read/export on the client triggers `KILL QUERY` on MySQL; draft assessments can be deleted, and follow-up cases support a `Cancelled` state with reason. |
| **DD-17** | **PII-Stripped, Timeout-Bounded `AI Assist`** | External LLM calls strip all student names/codes, enforce a $3\text{ s}$ timeout, and degrade gracefully so core school workflows never depend on AI availability. |

### 11.3 Updated Role & Permission Matrix

| Capability / Action | Admin | Head Teacher | Teacher | Student |
| --- | --- | --- | --- | --- |
| View sections & rosters | All | Department | Own sections | – |
| Record / correct attendance | – | Department (no time limit) | Own sections ($\le 7$ days, not future) | – |
| Create / delete draft assessments & enter scores | – | – (read-only) | Own sections (delete if unpublished) | – |
| Publish assessments & edit published scores | – | – | Own sections (audit reason post-publish) | – |
| View attendance, published scores & progress trends | All | Department | Own sections | Self only (`/me/*`) |
| View & dismiss/undo support flags | View | Department | Own sections | – |
| Create, update, close, or cancel follow-up cases | View / Reopen | Department (can reopen/cancel) | Own students (cannot reopen closed) | – |
| Use `AI Assist` (draft action plan / NL search) | – | Department (PII-stripped) | Own sections (PII-stripped) | – |
| Configure support rule thresholds | Global defaults | Own department overrides | – | – |
| Export CSV (cancellable, $\le 10,000$ rows) | All | Department | Own sections | – |
| Manage accounts, reset passwords, view audit log | Yes (full control) | – | – | – |

---

## 12. ADD Iterations (Iterations 1 – 7)

* **Iteration 1 – Overall Structure (`ASR10, ASR05`):** Selected a 4-layer Modular Monolith (UI $\rightarrow$ API $\rightarrow$ Feature Modules $\rightarrow$ Data Layer) with a shared kernel (`DD-01`–`DD-04`). Tactics: *Increase semantic coherence, Encapsulate, Restrict dependencies, Use an intermediary*. CI dependency checks enforce acyclic module imports.
* **Iteration 2 – Security & Admin Governance Backbone (`ASR01, ASR06`):** Implemented the Express middleware pipeline (`requestId` $\rightarrow$ `rateLimit` $\rightarrow$ `authenticate` $\rightarrow$ `authorize` $\rightarrow$ `validate` $\rightarrow$ `handler`) with deny-by-default route registration (`DD-05`–`DD-07`, `DD-15`). Tactics (Ch. 9): *Identify/Authenticate/Authorize actors, Limit access (SQL scope), Limit exposure (`/me` DTOs), Encrypt data (bcrypt $\ge 10$), Lock computer (429 throttling), Revoke access (Admin password reset & logout), Audit*.
* **Iteration 3 – Attendance Integrity, Speed & Cancellation (`ASR02, ASR07`):** Designed `AttendanceService` around an idempotent full-state `PUT` with row locking (`SELECT FOR UPDATE`), optimistic `version`, composite foreign keys to `ENROLLMENTS`, and `AbortController` / `KILL QUERY` cancellation (`DD-08`, `DD-16`). Tactics (Ch. 5 & 8): *Transactions/Rollback, Exception prevention, Reduce overhead (single bulk request), Bound execution times*.
* **Iteration 4 – Read Paths, Progress Tracking & Scalability (`ASR03, ASR08`):** Added composite indexes (`Q1`–`Q10`), bounded pagination ($\le 50$), $\le 10$-query aggregate dashboards, rolling student progress tracking (`ProgressDeclineRule` + `/me/progress`), and formula-sanitized CSV exports (`DD-10`, `DD-12`, `DD-13`). Tactics (Ch. 8): *Increase resource efficiency, Bound queue sizes (pool 10, queue 100), Increase concurrency*.
* **Iteration 5 – Support Rules, Case Lifecycle & AI Assist (`ASR04`):** Applied the **Strategy Pattern** (`SupportRule`: `AbsenceRule`, `LowScoreRule`, `ProgressDeclineRule`) evaluated as pure functions over SQL-filtered candidates, extended `FollowUpCase` with `Cancelled` state and teacher-reassignment inheritance, and isolated `AIAssistService` behind a PII-stripping, 3-second-timeout adapter (`DD-11`, `DD-17`). Tactics (Ch. 7 & 5): *Defer binding, Encapsulate, Degradation*.
* **Iteration 6 – Availability, Testability & Operations (`ASR05, ASR09`):** Added `GET /health` ($200\text{ ms}$), auto-reconnecting pool, isolated `darb_test` schema, deterministic seed scripts, and injected `Clock`/`IdGenerator` (`DD-14`). Tactics (Ch. 5 & 10): *Ping/echo, Monitor, Sandbox, Abstract data sources, Limit non-determinism*.
* **Iteration 7 – Interactive Usability & Visual Feedback (`ASR07`):** Designed familiar, low-cognitive-load UI patterns: single-screen roster grid with keyboard shortcuts, GPU-accelerated progress bars/sparklines, slide-over evidence drawers, and inline Zod error messages within $200\text{ ms}$. Tactics (Ch. 11): *Support user initiative (Cancel, Undo dismissal, Aggregate "Mark all present"), Support system initiative (Task & System models for truthful loading/saving/error states)*.

---

## 13. Architecture Views and Diagrams

Every diagram below includes a **Legend (Key)**, a **Bullet-Point Explanation**, and a **Draw.io Link** per Phase 3 Section 2 rules.

### 13.1 F1 – System Context Diagram (DFD Level 0)

```mermaid
flowchart LR
  subgraph LEGEND["Legend / Map Key"]
    direction TB
    L1["[Box] = External Human Actor / System"]
    L2["((Circle)) = DARB System Boundary"]
    L3["--> = Synchronous Data / Control Flow"]
  end

  T["Teacher"]
  H["Head Teacher<br/>(One Department)"]
  S["Student"]
  A["Admin"]
  O["Demo Operator"]
  LLM["External LLM API<br/>(Optional AI Assist)"]
  D(("DARB<br/>School Workflow &<br/>Student-Support System"))

  T -->|"credentials, attendance, scores,<br/>case updates, flag dismissals, AI draft req"| D
  D -->|"rosters, progress summaries, flags with evidence,<br/>tasks, advisory AI drafts"| T
  H -->|"credentials, post-7d corrections, case decisions,<br/>dept rule overrides, export req"| D
  D -->|"dept dashboard, flags, cases,<br/>progress trends, CSV exports"| H
  S -->|"credentials"| D
  D -->|"own attendance, published scores,<br/>visual progress summary (/me)"| S
  A -->|"credentials, user creation, password resets,<br/>dept/section/timetable/enrollment setup"| D
  D -->|"school dashboard, filtered audit logs,<br/>CSV exports"| A
  O -->|"migrate, seed, reset CLI commands"| D
  D -->|"health status (/health), structured logs"| O
  D <-->|"PII-stripped prompt / JSON draft<br/>(HTTPS, 3s timeout)"| LLM
```

* **Explanation:**
  * Defines the strict system boundary of DARB (`((Circle))`) and its six external interactors (`[Boxes]`).
  * **Teachers** and **Head Teachers** interact with classroom records, progress views, support flags, and follow-up cases within their authorized scope.
  * **Students** interact solely through read-only self-service endpoints (`/me/*`), receiving attendance, published grades, and progress trends.
  * **Admin** acts as the central custodian for account creation, password resets, academic structure, and audit inspection, with no grade/attendance entry privileges.
  * **External LLM API** receives only anonymized, PII-stripped prompts over HTTPS with a strict 3-second timeout.
* **Draw.io Link:** `https://app.diagrams.net/#DARB-F1-SystemContext` *(Import Mermaid in draw.io & publish public URL)*

---

### 13.2 F2 – Module Structure: Layers & Decomposition

```mermaid
flowchart TB
  subgraph LEGEND["Legend / Map Key"]
    direction TB
    L1["Solid Subgraph = Architectural Layer"]
    L2["Solid Arrow --> = Allowed Downward Layer Call"]
    L3["Dotted Arrow -.-> = Cross-Cutting Kernel / External Call"]
  end

  subgraph UI["UI Layer - React SPA (Browser)"]
    direction LR
    ui1["Role Pages & Routing"]
    ui2["Interactive Visuals<br/>(Roster Grid, Progress Bars, Slide-Over Drawer)"]
    ui3["API Client<br/>(AbortController Cancel, Retry, Error Mapper)"]
    ui4["Auth & Query State<br/>(In-Memory JWT, Loading/Empty/Error States)"]
  end

  subgraph API["API Layer - Express HTTP Pipeline"]
    direction LR
    api1["Middleware: requestId, Rate Limit, JWT Auth,<br/>RBAC Guard, Zod Validator, Error Handler"]
    api2["Module Routers & Controllers"]
    api3["/health & OpenAPI Spec"]
  end

  subgraph BIZ["Business Layer - Feature Modules"]
    direction LR
    m1["auth & accounts"]
    m2["access & academic"]
    m3["attendance"]
    m4["assessment & progress"]
    m5["support & followup"]
    m6["ai-assist"]
    m7["dashboard & export"]
    m8["audit"]
  end

  subgraph DATA["Data Layer"]
    direction LR
    d1["Module Repositories"]
    d2["Transaction Manager & Pool (Max 10, Query Kill)"]
    d3["Knex Migrations & Deterministic Seeds"]
  end

  KER["Shared Kernel: Zod Schemas, Error Types, Config, Logger, Clock, Bcrypt/JWT Utils"]
  MYSQL[("MySQL 8.4")]
  EXT["External LLM API"]

  UI -->|"HTTPS REST + JSON"| API
  API --> BIZ
  BIZ --> DATA
  DATA -->|"SQL over TCP"| MYSQL
  m6 -.->|"HTTPS (3s timeout, no PII)"| EXT
  API -.-> KER
  BIZ -.-> KER
  DATA -.-> KER
```

* **Explanation:**
  * Enforces a strict 4-tier layered architecture where dependencies flow downward only (`UI` $\rightarrow$ `API` $\rightarrow$ `Business` $\rightarrow$ `Data`).
  * The **API Layer** acts as the single security and validation chokepoint before any domain logic executes.
  * The **Business Layer** partitions domain responsibilities into cohesive feature modules (`attendance`, `assessment & progress`, `support & followup`, `ai-assist`, etc.).
  * The **Shared Kernel** provides cross-cutting utilities (`Clock`, `Zod`, `Logger`, error types) without introducing circular dependencies.
* **Draw.io Link:** `https://app.diagrams.net/#DARB-F2-ModuleLayers`

---

### 13.3 F3 – Module Structure: Uses Diagram (Acyclic Dependencies)

```mermaid
flowchart TB
  subgraph LEGEND["Legend / Map Key"]
    direction TB
    L1["Solid Arrow A --> B = Module A directly uses Module B's public API"]
    L2["Dotted Arrow A -.-> B = Read-only SQL join across B's tables (DD-03)"]
  end

  web["web (React SPA)"]
  http["http (HTTP Pipeline)"]

  subgraph FM["Back-End Feature Modules"]
    auth["auth"]
    accounts["accounts"]
    access["access (Policy & Scope)"]
    academic["academic"]
    attendance["attendance"]
    assessment["assessment"]
    progress["progress"]
    support["support (Rules & Flags)"]
    followup["followup (Cases)"]
    ai["ai-assist"]
    dashboard["dashboard"]
    export["export (CSV)"]
    audit["audit"]
  end

  kernel["kernel (TxManager, Zod, Clock, Logger, Security)"]

  web -.->|"REST/JSON"| http
  http --> FM
  FM --> kernel

  auth --> accounts
  auth --> audit
  accounts --> access
  accounts --> followup
  accounts --> audit
  academic --> access
  academic --> audit
  attendance --> access
  attendance --> academic
  attendance --> audit
  assessment --> access
  assessment --> academic
  assessment --> audit
  progress --> access
  progress -.->|"read-only"| attendance
  progress -.->|"read-only"| assessment
  support --> access
  support --> progress
  support -.->|"read-only"| attendance
  support -.->|"read-only"| assessment
  support --> academic
  support --> audit
  followup --> access
  followup --> support
  followup --> academic
  followup --> audit
  ai --> access
  ai --> support
  ai --> academic
  dashboard --> access
  dashboard --> support
  dashboard --> followup
  dashboard --> attendance
  dashboard --> progress
  export --> access
  export -.->|"read-only"| attendance
  export -.->|"read-only"| assessment
  export -.->|"read-only"| followup
  export --> audit
```

* **Explanation:**
  * Demonstrates a strictly **Directed Acyclic Graph (DAG)** of module dependencies—enforced automatically in CI (`MOD-01`).
  * `attendance` and `assessment` never depend on `support`, `progress`, or `ai-assist`, guaranteeing that rule changes or AI updates cannot break core record capture (`AS-06`).
  * `accounts` calls `followup` solely to reassign open cases to the department Head Teacher when a teacher is disabled or moved (`FIX-05`).
  * Dotted lines indicate the controlled read-model exception (`DD-03`) for fast SQL aggregations.
* **Draw.io Link:** `https://app.diagrams.net/#DARB-F3-UsesDiagram`

---

### 13.4 F4 – Module Structure: Domain Class Diagram

```mermaid
classDiagram
  direction LR
  class Role {
    <<enumeration>>
    admin
    head_teacher
    teacher
    student
  }
  class AttendanceStatus {
    <<enumeration>>
    Present
    Absent
    Late
    Excused
  }
  class CaseStatus {
    <<enumeration>>
    Open
    InProgress
    Closed
    Cancelled
  }
  class User {
    +int id
    +string username
    +string displayName
    +string passwordHash
    +Role role
    +string status
    +boolean mustChangePassword
  }
  class StaffProfile {
    +int userId
    +int departmentId
  }
  class StudentProfile {
    +int userId
    +string studentCode
  }
  class Department {
    +int id
    +string name
    +int headUserId
  }
  class Subject {
    +int id
    +string name
  }
  class ClassSection {
    +int id
    +string label
    +int capacity
  }
  class TimetableSlot {
    +int weekday
    +int periodNo
  }
  class Enrollment {
    +date startDate
    +date endDate
  }
  class AttendanceSession {
    +int id
    +date sessionDate
    +int periodNo
    +int version
  }
  class AttendanceRecord {
    +AttendanceStatus status
    +int updatedBy
    +datetime updatedAt
  }
  class Assessment {
    +int id
    +string title
    +date assessmentDate
    +decimal maxScore
    +datetime publishedAt
    +int version
  }
  class Score {
    +decimal value
    +int updatedBy
  }
  class StudentProgressSummary {
    <<computed value object>>
    +decimal attendanceRate
    +int lateCount
    +decimal averageScore
    +string trendDirection
  }
  class SupportRuleSetting {
    +string ruleKey
    +boolean enabled
    +json params
  }
  class SupportFlag {
    <<computed value object>>
    +string ruleKey
    +date windowStart
    +date windowEnd
    +decimal threshold
    +decimal observed
    +list evidence
  }
  class FlagDismissal {
    +int id
    +string ruleKey
    +decimal observedAtDismissal
    +date suppressUntil
    +string reason
    +datetime revokedAt
  }
  class FollowUpCase {
    +int id
    +string source
    +string ruleKey
    +string reason
    +CaseStatus status
    +string nextAction
    +string resolutionNote
    +int version
  }
  class Session {
    +int id
    +string refreshHash
    +datetime expiresAt
    +datetime revokedAt
  }
  class AuditLog {
    +int id
    +string action
    +string entityType
    +json oldValue
    +json newValue
    +datetime occurredAt
    +string requestId
  }

  User "1" --> "0..1" StaffProfile : has
  User "1" --> "0..1" StudentProfile : has
  User --> Role
  User "1" --> "*" Session : authenticates
  User "1" --> "*" AuditLog : performs
  Department "1" --> "*" StaffProfile : employs
  Department "1" --> "0..1" StaffProfile : headed by
  Department "1" --> "*" Subject : offers
  Department "0..1" --> "*" SupportRuleSetting : overrides
  Subject "1" --> "*" ClassSection : taught as
  StaffProfile "1" --> "*" ClassSection : teaches
  ClassSection "1" --> "*" TimetableSlot : scheduled at
  ClassSection "1" --> "*" Enrollment : enrolls
  StudentProfile "1" --> "*" Enrollment : enrolled in
  ClassSection "1" --> "*" AttendanceSession : has
  AttendanceSession "1" --> "*" AttendanceRecord : contains
  StudentProfile "1" --> "*" AttendanceRecord : marked in
  AttendanceRecord --> AttendanceStatus
  ClassSection "1" --> "*" Assessment : has
  Assessment "1" --> "*" Score : contains
  StudentProfile "1" --> "*" Score : earns
  StudentProgressSummary ..> StudentProfile : summarizes
  SupportFlag ..> StudentProfile : flags
  StudentProfile "1" --> "*" FlagDismissal : dismissed for
  StudentProfile "1" --> "*" FollowUpCase : subject of
  StaffProfile "1" --> "*" FollowUpCase : owns
  FollowUpCase --> CaseStatus
```

* **Explanation:**
  * **Legend:** `-->` denotes association with multiplicity (`1`, `0..1`, `*`); `..>` denotes dependency on computed value objects (`SupportFlag`, `StudentProgressSummary`); `<<enumeration>>` denotes fixed domain constants.
  * Captures all domain entities, including the expanded `CaseStatus` (`Open`, `InProgress`, `Closed`, `Cancelled`) and `StudentProgressSummary` for longitudinal student progress tracking (`FIX-02`, `FIX-03`).
* **Draw.io Link:** `https://app.diagrams.net/#DARB-F4-DomainClass`

---

### 13.5 F5 – Module Structure: Key Services & Patterns Class Diagram

```mermaid
classDiagram
  direction TB
  class SupportRule {
    <<interface>>
    +string key
    +defaultParams() Params
    +evaluate(evidence, params) SupportFlag
  }
  class AbsenceRule {
    +evaluate(evidence, params) SupportFlag
  }
  class LowScoreRule {
    +evaluate(evidence, params) SupportFlag
  }
  class ProgressDeclineRule {
    +evaluate(evidence, params) SupportFlag
  }
  SupportRule <|.. AbsenceRule
  SupportRule <|.. LowScoreRule
  SupportRule <|.. ProgressDeclineRule

  class SupportService {
    +listFlags(actor, filters, page) FlagPage
    +getFlagDetail(actor, studentId, sectionId, ruleKey) FlagDetail
    +dismissFlag(actor, cmd) Dismissal
    +restoreFlag(actor, dismissalId) void
  }
  class ProgressService {
    +getStudentProgress(actor, studentId) StudentProgressSummary
    +getSectionProgress(actor, sectionId) List~StudentProgressSummary~
  }
  class AIAssistService {
    +draftActionPlan(actor, flagRef) ActionPlanDraft
    +translateSearchQuery(actor, naturalQuery) StructuredFilter
  }
  class LLMGateway {
    <<interface>>
    +complete(anonymizedPrompt, timeoutMs) JSON
  }
  class HttpLLMClient {
    +complete(anonymizedPrompt, timeoutMs) JSON
  }
  LLMGateway <|.. HttpLLMClient

  class AccessPolicy {
    +can(actor, action) boolean
    +scopeFor(actor) Scope
    +canRecordAttendance(actor, section, date) boolean
  }
  class AttendanceService {
    +getSession(actor, sectionId, date, period) SessionDto
    +saveSession(actor, ref, expectedVersion, records) SaveResult
    +correctRecord(actor, ref, studentId, status, reason, version) SaveResult
  }
  class TransactionManager {
    +runInTransaction(work) Result
  }
  class Clock {
    <<interface>>
    +now() datetime
    +today() date
  }

  SupportService o-- SupportRule : evaluates
  SupportService --> AccessPolicy
  SupportService --> ProgressService
  SupportService --> Clock
  ProgressService --> AccessPolicy
  AIAssistService --> AccessPolicy
  AIAssistService --> SupportService
  AIAssistService --> LLMGateway
  AttendanceService --> AccessPolicy
  AttendanceService --> TransactionManager
  AttendanceService --> Clock
```

* **Explanation:**
  * **Legend:** `..|>` denotes interface implementation (Strategy / Adapter pattern); `o--` denotes aggregation; `-->` denotes service dependency.
  * **Strategy Pattern (`SupportRule`):** Encapsulates `AbsenceRule`, `LowScoreRule`, and `ProgressDeclineRule` as pure, side-effect-free functions (`TST-01`).
  * **Adapter Pattern (`LLMGateway`):** Isolates `AIAssistService` from external HTTP calls so timeouts ($3\text{ s}$) and unit test mocks are cleanly handled (`DD-17`).
  * **Policy & Unit of Work:** `AccessPolicy` and `TransactionManager` centralize authorization scope and ACID rollbacks across services.
* **Draw.io Link:** `https://app.diagrams.net/#DARB-F5-ServicePatterns`

---

### 13.6 F6 – Component & Connector (C&C) and Deployment Allocation View

```mermaid
flowchart LR
  subgraph LEGEND["Legend / Map Key"]
    direction TB
    L1["Outer Box = Hardware / Execution Node"]
    L2["Inner Box = Runtime Component"]
    L3["Cylinder = Relational Database"]
    L4["C1..C5 = Network / IPC Connectors"]
  end

  subgraph CLIENT["Node 1: Client Device (Browser)"]
    SPA["Web SPA (React)<br/>Interactive Roster, Progress Visuals,<br/>AbortController, In-Memory JWT"]
  end

  subgraph APPHOST["Node 2: Application Host (Linux/Windows Server)"]
    subgraph NODEPROC["Node.js LTS Process (Stateless Event Loop)"]
      API["HTTP Pipeline<br/>Auth, RBAC, Zod, Error Envelope, /health"]
      ID["Identity<br/>(auth + accounts)"]
      AA["Academic & Access<br/>(academic + scope)"]
      ATT["Attendance"]
      ASM["Assessment & Progress"]
      SF["Support & Follow-Up"]
      AI["AI Assist<br/>(PII Stripper + 3s Timeout)"]
      REP["Reporting<br/>(Dashboard + CSV Export)"]
      AUD["Audit"]
      DA["Data Access<br/>(Knex, TxManager, Pool Max 10)"]
    end
    OPS["Ops CLI Scripts<br/>(migrate, seed, reset)"]
  end

  subgraph DBHOST["Node 3: Database Server"]
    DB[("MySQL 8.4<br/>darb & darb_test")]
  end

  subgraph EXTCLOUD["Node 4: External Cloud"]
    LLM["OpenAI-Compatible LLM API"]
  end

  subgraph GH["Node 5: GitHub CI"]
    CI["Actions Runner<br/>(Node + MySQL Service)"]
  end

  SPA <-->|"C1: HTTPS REST/JSON + AbortController<br/>Bearer JWT + HttpOnly Refresh Cookie"| API
  API --> ID & AA & ATT & ASM & SF & AI & REP & AUD
  ID & AA & ATT & ASM & SF & AUD --> DA
  AI <-->|"C2: HTTPS JSON (No PII, 3s timeout)"| LLM
  DA <-->|"C3: MySQL TCP/3306 (Pooled + KILL QUERY)"| DB
  OPS -->|"C4: MySQL TCP/3306 (DDL/Seed)"| DB
  CI -.->|"C5: Automated Test Suite (darb_test)"| DB
```

* **Explanation:**
  * Combines the runtime **Component-and-Connector (C&C)** view with **Deployment Allocation** across five nodes (`Node 1` Browser, `Node 2` App Host, `Node 3` MySQL DB, `Node 4` External LLM, `Node 5` GitHub CI).
  * In-process arrows inside `Node.js` represent low-latency synchronous/async function calls; cross-boundary connectors (`C1`–`C5`) specify exact protocols, timeouts, and security tokens.
  * Stateless design (`DD-05`) allows horizontal scaling of `Node 2` behind a load balancer without sticky sessions.
* **Draw.io Link:** `https://app.diagrams.net/#DARB-F6-CC-Deployment`

---

### 13.7 F7 – Data Model (Entity-Relationship Diagram)

```mermaid
erDiagram
  USERS ||--o| STAFF_PROFILES : has
  USERS ||--o| STUDENT_PROFILES : has
  USERS ||--o{ SESSIONS : owns
  USERS ||--o{ AUDIT_LOGS : triggers
  DEPARTMENTS ||--o{ STAFF_PROFILES : employs
  DEPARTMENTS ||--o{ SUBJECTS : offers
  DEPARTMENTS ||--o{ SUPPORT_RULE_SETTINGS : configures
  SUBJECTS ||--o{ CLASS_SECTIONS : instantiated_as
  STAFF_PROFILES ||--o{ CLASS_SECTIONS : teaches
  CLASS_SECTIONS ||--o{ TIMETABLE_SLOTS : scheduled_in
  CLASS_SECTIONS ||--o{ ENROLLMENTS : holds
  STUDENT_PROFILES ||--o{ ENROLLMENTS : enrolled_in
  CLASS_SECTIONS ||--o{ ATTENDANCE_SESSIONS : tracks
  ATTENDANCE_SESSIONS ||--o{ ATTENDANCE_RECORDS : contains
  ENROLLMENTS ||--o{ ATTENDANCE_RECORDS : constrains
  CLASS_SECTIONS ||--o{ ASSESSMENTS : evaluates
  ASSESSMENTS ||--o{ SCORES : records
  ENROLLMENTS ||--o{ SCORES : constrains
  STUDENT_PROFILES ||--o{ FLAG_DISMISSALS : suppressed_for
  STUDENT_PROFILES ||--o{ FOLLOW_UP_CASES : subject_of
  STAFF_PROFILES ||--o{ FOLLOW_UP_CASES : assigned_to

  USERS {
    bigint id PK
    varchar username UK
    varchar display_name
    varchar password_hash
    enum role
    enum status
    bool must_change_password
  }
  CLASS_SECTIONS {
    bigint id PK
    bigint subject_id FK
    bigint teacher_id FK
    varchar label
    int capacity "CHECK 1..30"
  }
  TIMETABLE_SLOTS {
    bigint id PK
    bigint section_id FK
    bigint teacher_id FK
    tinyint weekday
    tinyint period_no "UK(section_id,weekday,period_no) & UK(teacher_id,weekday,period_no)"
  }
  ATTENDANCE_SESSIONS {
    bigint id PK
    bigint section_id FK
    date session_date
    tinyint period_no "UK(section_id,session_date,period_no)"
    int version
  }
  ATTENDANCE_RECORDS {
    bigint session_id PK
    bigint student_id PK
    bigint section_id FK "Composite FK to ENROLLMENTS"
    enum status "Present, Absent, Late, Excused"
    bigint updated_by FK
  }
  ASSESSMENTS {
    bigint id PK
    bigint section_id FK
    varchar title
    decimal max_score "CHECK > 0"
    datetime published_at
    int version
  }
  SCORES {
    bigint assessment_id PK
    bigint student_id PK
    decimal value "CHECK >= 0"
    bigint section_id FK "Composite FK to ENROLLMENTS"
  }
  FOLLOW_UP_CASES {
    bigint id PK
    bigint student_id FK
    bigint section_id FK
    varchar rule_key
    bigint owner_id FK
    enum status "Open, InProgress, Closed, Cancelled"
    date next_action_due
    text resolution_note "CHECK required if Closed/Cancelled"
    int version
  }
  AUDIT_LOGS {
    bigint id PK
    bigint actor_id FK
    varchar action
    varchar entity_type
    bigint entity_id
    json old_value
    json new_value
    varchar reason
    datetime occurred_at
    varchar request_id
  }
```

* **Explanation:**
  * **Legend:** `PK` = Primary Key, `FK` = Foreign Key, `UK` = Unique Constraint, `CHECK` = Database-enforced invariant.
  * Enforces critical domain invariants directly in MySQL: `UK(teacher_id, weekday, period_no)` prevents teacher double-booking (`FIX-05`); composite FKs on `ATTENDANCE_RECORDS` and `SCORES` prevent recording data for non-enrolled students (`REL-03`); `CHECK` on `FOLLOW_UP_CASES` enforces non-blank resolution/cancellation notes (`REL-05`).
* **Draw.io Link:** `https://app.diagrams.net/#DARB-F7-DataModel`

---

### 13.8 Core Sequence Diagrams (`SD-01` to `SD-06`)

*(Legend for all Sequence Diagrams: Solid arrow `->` = synchronous/async call; Dashed arrow `-->` = return response; `alt/else` = mutually exclusive conditional branches; `opt` = optional block).*

#### SD-01: Sign In & Credential Throttling
```mermaid
sequenceDiagram
  actor U as User (Any Role)
  participant SPA as Web SPA
  participant API as HTTP Pipeline
  participant ID as Identity
  participant DA as Data Access
  participant DB as MySQL

  U->>SPA: Submit username & password
  SPA->>API: POST /auth/login
  API->>API: Assign requestId, validate Zod body
  alt Invalid input shape
    API-->>SPA: 422 Field validation errors
    SPA-->>U: Show inline field error (<= 200 ms)
  else Valid input
    API->>ID: login(username, password, ip)
    ID->>DA: countRecentFailures(username, ip, 15m)
    DA->>DB: SELECT COUNT(*) FROM login_attempts
    DB-->>DA: count
    alt count >= 5
      ID-->>API: ThrottledError
      API-->>SPA: 429 Too Many Requests
      SPA-->>U: Show lockout cooldown message
    else count < 5
      ID->>DA: findUserByUsername(username)
      DA->>DB: SELECT * FROM users WHERE username = ?
      DB-->>DA: user or null
      ID->>ID: bcrypt.compare (constant-time dummy hash if null)
      alt Invalid credentials or disabled account
        ID->>DA: insertAttempt(failed)
        API-->>SPA: 401 Generic invalid credentials
        SPA-->>U: Show error message
      else Valid & active
        ID->>DA: createSession(refreshHash) & insertAttempt(ok)
        DA->>DB: BEGIN; INSERT sessions; INSERT login_attempts; COMMIT
        ID-->>API: accessToken (15m JWT), refreshCookie
        API-->>SPA: 200 OK + Set-Cookie (HttpOnly, SameSite=Strict)
        SPA-->>U: Navigate to role dashboard
      end
    end
  end
```
* **Explanation:** Proves `AS-15` and `SEC-04` via per-account/IP login throttling, constant-time `bcrypt` verification, and database-backed refresh sessions.
* **Draw.io Link:** `https://app.diagrams.net/#DARB-SD01-SignIn`

#### SD-02: Atomic Bulk Attendance Save & Cancellation
```mermaid
sequenceDiagram
  actor T as Teacher
  participant SPA as Web SPA
  participant API as HTTP Pipeline
  participant ATT as Attendance
  participant AA as Academic & Access
  participant AUD as Audit
  participant DA as Data Access
  participant DB as MySQL

  T->>SPA: Mark exceptions (pills) & click Save
  SPA->>SPA: Disable Save, show "Saving..." (<= 100 ms)
  SPA->>API: PUT /sections/{id}/attendance/{date}/{period} (expectedVersion, records)
  API->>API: Authenticate JWT, check Teacher role, validate Zod schema
  API->>ATT: saveSession(actor, ref, expectedVersion, records)
  ATT->>AA: scopeFor(actor) & canRecordAttendance(actor, section, date)
  alt Out of scope or >7 days / future date
    ATT-->>API: 404 NotFound or 403 Forbidden
    API-->>SPA: Error envelope
    SPA-->>T: Show error, preserve entered grid
  else Authorized
    ATT->>DA: BEGIN; upsert session; SELECT ... FOR UPDATE
    DA->>DB: Lock session row & load enrolled roster
    ATT->>ATT: Validate 30 enrolled students & compute diff
    alt Empty diff (double-click retry)
      DA->>DB: ROLLBACK
      API-->>SPA: 200 OK (changed: 0)
      SPA-->>T: Show "Saved"
    else Stale expectedVersion with changes
      DA->>DB: ROLLBACK
      API-->>SPA: 409 Conflict (current records)
      SPA-->>T: Prompt teacher to review updates
    else Valid changes
      ATT->>DA: Upsert changed records & bump version
      ATT->>AUD: record(tx, attendanceChanges)
      DA->>DB: INSERT audit_logs; COMMIT
      alt DB error at any step
        DA->>DB: ROLLBACK
        API-->>SPA: 503 PersistenceError
        SPA-->>T: "Not saved" + Retry button (0 lost entries)
      else Commit succeeds
        API-->>SPA: 200 OK (version, changed)
        SPA-->>T: Show "Saved" checkmark
      end
    end
  end
```
* **Explanation:** Proves `AS-09`, `AS-10`, and `AS-13` with optimistic version locking, idempotent double-click handling, full transaction rollback on fault, and same-transaction audit logging.
* **Draw.io Link:** `https://app.diagrams.net/#DARB-SD02-AttendanceSave`

#### SD-03: Department Dashboard, Progress Trends & Flag Evidence Drawer
```mermaid
sequenceDiagram
  actor H as Head Teacher
  participant SPA as Web SPA
  participant API as HTTP Pipeline
  participant REP as Reporting
  participant AA as Academic & Access
  participant SF as Support & Follow-Up
  participant DA as Data Access
  participant DB as MySQL

  H->>SPA: Open Department Dashboard
  SPA->>API: GET /dashboard/department (with AbortController signal)
  API->>REP: getDepartmentDashboard(actor)
  REP->>AA: scopeFor(actor) (department_id)
  REP->>DA: Aggregate attendance, progress trends & top-10 flags/cases (<= 10 SQL queries)
  DA->>DB: Indexed GROUP BY / HAVING queries (excluding active dismissals)
  DB-->>DA: Aggregate counts & top-10 rows
  SF->>SF: Evaluate pure SupportRule functions & build explanations
  REP-->>API: Dashboard DTO (<= 100 KB)
  API-->>SPA: 200 OK
  SPA-->>H: Animate progress bars, display flag & case widgets

  H->>SPA: Click a Support Flag row
  SPA->>API: GET /flags/{studentId}/{sectionId}/{ruleKey}
  API->>SF: getFlagDetail(actor, key)
  SF->>DA: Fetch underlying attendance/score evidence in window
  DA->>DB: SELECT evidence records WHERE scope matches
  DB-->>DA: Evidence rows
  API-->>SPA: 200 OK (rule, window, threshold, observed, evidence, non-diagnosis notice)
  SPA-->>H: Slide open "Why this flag appeared" drawer
```
* **Explanation:** Proves `AS-11` and `AS-14`, keeping dashboard latency under $1,000\text{ ms}$ via $\le 10$ indexed aggregate queries while providing full evidence drill-down in a non-disruptive slide-over drawer.
* **Draw.io Link:** `https://app.diagrams.net/#DARB-SD03-DashboardFlags`

#### SD-04: Follow-Up Case Creation, Closure & Cancellation
```mermaid
sequenceDiagram
  actor U as Teacher or Head Teacher
  participant SPA as Web SPA
  participant API as HTTP Pipeline
  participant SF as Support & Follow-Up
  participant AUD as Audit
  participant DA as Data Access
  participant DB as MySQL

  U->>SPA: Submit status update (Closed or Cancelled) + note
  SPA->>API: PATCH /cases/{id} (status, resolutionNote, expectedVersion)
  API->>SF: updateCase(actor, id, cmd)
  SF->>DA: BEGIN; SELECT * FROM follow_up_cases WHERE id = ? FOR UPDATE
  DB-->>DA: caseRow
  alt Out of scope
    DA->>DB: ROLLBACK
    API-->>SPA: 404 NotFound
  else Stale expectedVersion
    DA->>DB: ROLLBACK
    API-->>SPA: 409 Conflict
  else Target is Closed or Cancelled and resolutionNote is blank
    DA->>DB: ROLLBACK
    API-->>SPA: 422 ValidationError (note required)
    SPA-->>U: Highlight note input inline
  else Valid transition
    SF->>DA: UPDATE follow_up_cases SET status=?, resolution_note=?, version=version+1
    SF->>AUD: record(tx, caseStatusChange)
    DA->>DB: INSERT audit_logs; COMMIT
    API-->>SPA: 200 OK (updated case)
    SPA-->>U: Update case badge in place
  end
```
* **Explanation:** Proves `BG04`, `REL-05`, and `FIX-02`, enforcing non-blank resolution/cancellation notes via both service validation and database `CHECK` constraints.
* **Draw.io Link:** `https://app.diagrams.net/#DARB-SD04-FollowUpCase`

#### SD-05: Student Self-Service Attendance, Results & Progress View
```mermaid
sequenceDiagram
  actor S as Student
  participant SPA as Web SPA
  participant API as HTTP Pipeline
  participant ASM as Assessment & Progress
  participant DA as Data Access
  participant DB as MySQL

  S->>SPA: Open "My Progress & Grades"
  SPA->>API: GET /me/progress (Bearer JWT)
  API->>API: Authenticate JWT (extract actor.userId), authorize Student role
  Note over API,ASM: Student ID comes strictly from JWT sub—never from URL or query params
  API->>ASM: getOwnProgressAndResults(actor.userId)
  ASM->>DA: Query attendance summary & published assessments only
  DA->>DB: SELECT ... WHERE student_id = actor.userId AND published_at IS NOT NULL
  DB-->>DA: Student rows
  ASM-->>API: Allowlisted StudentDTO (0 staff notes, 0 internal flags)
  API-->>SPA: 200 OK
  SPA-->>S: Render animated progress bars & published grade list

  Note over S,DB: Security Negative Path
  S->>API: GET /me/progress?studentId=999
  API->>API: Strict Zod query schema rejects unknown studentId parameter
  API-->>S: 422 Unprocessable Entity (0 records leaked)
```
* **Explanation:** Proves `AS-04`, `SEC-03`, and `FIX-03`, guaranteeing student privacy via token-bound `/me` endpoints and allowlisted DTOs.
* **Draw.io Link:** `https://app.diagrams.net/#DARB-SD05-StudentSelfView`

#### SD-06: Advisory AI Action-Plan Drafting & Graceful Fallback (New)
```mermaid
sequenceDiagram
  actor T as Teacher or Head Teacher
  participant SPA as Web SPA
  participant API as HTTP Pipeline
  participant AI as AI Assist
  participant SF as Support & Follow-Up
  participant LLM as External LLM API

  T->>SPA: Click "Draft Action Plan" inside Flag Drawer
  SPA->>API: POST /ai/draft-action-plan (studentId, sectionId, ruleKey)
  API->>AI: draftActionPlan(actor, flagRef)
  AI->>SF: getFlagDetail(actor, flagRef) (verifies scope & flag validity)
  SF-->>AI: Rule metadata & counts
  AI->>AI: Strip all student PII (name, code, ID replaced with anonymized token)
  AI->>LLM: HTTPS POST /chat/completions (timeout = 3,000 ms)
  alt LLM responds within 3 s
    LLM-->>AI: Structured JSON checklist (3 suggested actions)
    AI-->>API: 200 OK (advisoryDraft)
    API-->>SPA: Populate editable action-plan draft in UI
    SPA-->>T: Review & edit draft before saving case
  else LLM times out (> 3 s) or returns 5xx
    LLM-->>AI: Timeout / Error
    AI-->>API: 503 AIUnavailable (graceful fallback code)
    API-->>SPA: Hide AI draft button, keep manual case form active
    SPA-->>T: "AI assistant temporarily unavailable—enter action manually"
  end
```
* **Explanation:** Proves `DD-17` and `AVL-01`, ensuring external AI latency or failure never blocks case creation and no student PII ever leaves DARB's server.
* **Draw.io Link:** `https://app.diagrams.net/#DARB-SD06-AIAssist`

---

## 14. Complete Design Checklists (Chapters 5, 7, 8, 9, 10 & 11)

### 14.1 Availability (Chapter 5)
| Checklist Category | Architectural Realization in DARB |
| --- | --- |
| **Allocation of responsibilities** | Critical write paths (`attendance`, `auth`) isolate fault detection in `HTTP Pipeline` (`requestId`, global error handler) and `GET /health`. |
| **Coordination model** | Synchronous HTTP with $10\text{ s}$ timeout, client `AbortController` + MySQL `KILL QUERY` cancellation, and safe retry on idempotent `GET`/`PUT`. |
| **Data model** | Full ACID transactions on writes; failed saves leave zero partial rows and preserve unsaved UI state (`AVL-03`). |
| **Mapping among elements** | Stateless Node.js process allows horizontal instance restart; `mysql2` connection pool auto-reconnects within $30\text{ s}$ of DB recovery. |
| **Resource management** | Pool capped at 10 connections (queue limit 100 $\rightarrow$ fast `HTTP 503`); external AI bounded by a $3\text{ s}$ timeout. |
| **Binding time** | Timeouts, pool sizes, and rate limits bound via `.env` at startup; recovery procedures documented (`<= 5 min`). |
| **Choice of technology** | Node.js LTS + MySQL 8.4 InnoDB row locking and transactions; `k6` and fault-injection tests verify recovery. |

### 14.2 Modifiability (Chapter 7)
| Checklist Category | Architectural Realization in DARB |
| --- | --- |
| **Allocation of responsibilities** | High-churn concerns—support rules, progress formulas, AI prompts, and API schemas—are encapsulated in dedicated modules (`MOD-01`). |
| **Coordination model** | Acyclic in-process module calls (`F3`) and OpenAPI/Zod contracts; external LLM isolated behind `LLMGateway` adapter. |
| **Data model** | Single-module table ownership (`DD-02`), versioned Knex migrations (`up`/`down`), and DB-stored rule overrides (`SUPPORT_RULE_SETTINGS`). |
| **Mapping among elements** | 1-to-1 mapping from modules to folders and routers (`Section 10.1`); CI dependency linter rejects cross-module internal imports. |
| **Resource management** | Pagination limits (25/50), CSV export caps (10,000), and AI token limits externalized as configuration parameters. |
| **Binding time** | Rule thresholds and enable/disable toggles bound at **runtime** via Admin/Head Teacher settings; schema bound via migrations. |
| **Choice of technology** | TypeScript/Node.js, Knex migrations, Zod schemas, and OpenAPI enable single-PR contract evolution (`AS-12`). |

### 14.3 Performance (Chapter 8)
| Checklist Category | Architectural Realization in DARB |
| --- | --- |
| **Allocation of responsibilities** | Latency-critical paths (`roster read`, `bulk attendance PUT`, `dashboard`, `search`) have explicit P95 budgets (`PERF-01`–`PERF-04`). |
| **Coordination model** | Non-blocking event loop I/O; single bulk `PUT` replaces 30 individual row requests (`Reduce overhead`). |
| **Data model** | 10 composite indexes (`Q1`–`Q10`), SQL `GROUP BY`/`HAVING` aggregations, and bounded `LIMIT` clauses eliminate full table scans. |
| **Mapping among elements** | API and MySQL co-located on low-latency loopback in demo; static SPA served from same origin. |
| **Resource management** | Connection pool (10), queue bound (100), login rate limiter (protecting CPU-bound `bcrypt`), and DB statement timeouts. |
| **Binding time** | Rule settings cached per request inside the 10-query dashboard budget; SQL execution plans pre-verified via `EXPLAIN`. |
| **Choice of technology** | MySQL 8.4 InnoDB multi-row `INSERT ... ON DUPLICATE KEY UPDATE` and `k6` load benchmarking under RTC. |

### 14.4 Security (Chapter 9)
| Checklist Category | Architectural Realization in DARB |
| --- | --- |
| **Allocation of responsibilities** | `Identity` authenticates; `AccessPolicy` authorizes; `HTTP Pipeline` validates/throttles; `Audit` logs; `AI Assist` strips PII. |
| **Coordination model** | Single HTTPS/HTTP entry pipeline; 15-min Bearer JWT + `HttpOnly SameSite=Strict` refresh cookie + `X-Requested-With` CSRF guard. |
| **Data model** | Password hashes isolated in `USERS`; staff notes excluded from student DTOs; `AUDIT_LOGS` written inside the business transaction. |
| **Mapping among elements** | Role scopes (`Admin`, `Head Teacher`, `Teacher`, `Student`) injected directly into SQL `WHERE` clauses (`DD-06`). |
| **Resource management** | Per-account/IP login throttling (5 attempts/15 min $\rightarrow$ `429`), CSV 10,000-row cap, and strict Zod rejection of unknown parameters. |
| **Binding time** | JWT signing keys and DB credentials injected from environment variables at startup (never committed). |
| **Choice of technology** | `bcrypt` (cost $\ge 10$), parameterized Knex SQL queries (0 SQL injection surface), and strict Zod schemas. |

### 14.5 Testability (Chapter 10 — Bass et al.)
| Checklist Category | Architectural Realization in DARB |
| --- | --- |
| **Allocation of responsibilities** | Highest test coverage targets `access`, `attendance` transactions, and `SupportRule` boundaries. Dedicated testability hooks include the automated **route-registry permission assertion** (`SEC-01`), pure rule evaluators (`TST-01`), and `GET /health` build/seed metadata. |
| **Coordination model** | Deterministic request/response coordination with unique `requestId` correlation across HTTP headers, responses, and structured logs; external LLM calls are wrapped behind `LLMGateway` so tests inject deterministic stub responses without network calls. |
| **Data model** | Core transactional abstractions (`AttendanceSession`, `Assessment`, `FollowUpCase`) expose explicit `version` columns for deterministic concurrency testing. `Clock` and `IdGenerator` interfaces are injected into services so date-window rules (7-day lock, 14-day absence window, snooze expiry) are tested instantaneously. |
| **Mapping among architectural elements** | Modules map 1-to-1 to directory boundaries and Express routers (`Section 10.1`). Illegal architectural mappings (e.g., `attendance` importing `support`) are detected automatically at build time by the CI dependency-cruiser check (`MOD-01`). |
| **Resource management** | Integration tests execute against an isolated `darb_test` schema on the exact same MySQL 8.4 engine, guarded by an env-name check (`TST-02`). Pool size, timeouts, and rate limits are configurable via `.env` so tests can shrink pool size to `1` to deterministically verify `HTTP 503` saturation handling. |
| **Binding time** | Runtime-bound rule thresholds (`SUPPORT_RULE_SETTINGS`) and feature flags are seeded directly via repository fixtures in test setup, allowing every threshold boundary (`threshold - 1`, `threshold`, `threshold + 1`) to be exercised without UI steps. |
| **Choice of technology** | Jest/Vitest for unit and API integration tests, `supertest` for HTTP contract verification, `k6` for RTC load tests, and GitHub Actions with a MySQL 8.4 service container for repeatable, zero-cost CI execution (`npm test <= 3 min`). |

### 14.6 Usability (Chapter 11 — Bass et al.)
| Checklist Category | Architectural Realization in DARB |
| --- | --- |
| **Allocation of responsibilities** | Dedicated UI responsibilities support user learning, speed, and error recovery: the single-screen **30-student roster grid**, `"Mark all present"` bulk action, inline field-level validation (`<= 200 ms`), the slide-over **"Why this flag appeared"** evidence drawer, and visual progress bars (`USE-01`–`USE-05`). |
| **Coordination model** | Immediate perceptual feedback keeps users oriented: `"Saving..."` appears within $\le 100\text{ ms}$, save confirmation appears only after `HTTP 200` commit, skeleton shimmers load within $\le 300\text{ ms}$, and long CSV exports expose an active **Cancel** button (`AbortController`). |
| **Data model** | Fine-grained session scoping (1 section, 1 date, 1 period) makes correcting a mistake trivial without rolling back unrelated data. Flag dismissals explicitly store `revoked_at` to support one-click **Undo** (`FR31`), and unsaved form state is preserved on network failure (`AVL-03`). |
| **Mapping among architectural elements** | Internal backend modules (`access`, `audit`, `ai-assist`) are completely hidden behind role-oriented mental models (*"My Classes"*, *"Department Overview"*, *"My Progress"*), so staff and students never confront system architecture concepts. |
| **Resource management** | List pagination defaults to 25 (capped at 50) and dashboards bound top items to 10 per rule, preventing users from accidentally loading sluggish multi-thousand-row screens that degrade task completion time. |
| **Binding time** | Runtime user customization is restricted to safe, reversible staff controls (department rule thresholds, flag snooze dates, editable AI action drafts) with sensible defaults out of the box—preventing misconfiguration. |
| **Choice of technology** | React + TypeScript with shared accessible components, keyboard navigation shortcuts (`P/A/L/E` in the roster grid), GPU-accelerated CSS/Framer transitions (`prefers-reduced-motion` compliant), and shared Zod schemas that turn validation errors into inline contextual help. |

---

# Part III – Phase 3: Architecture Validation & Verification

## 15. View-to-View Mapping Table

Maps every logical code module (`F2`/`F3`) to its runtime Component-and-Connector element (`F6`), physical/virtual deployment node, and architectural notes.

| Module Name (Code) | C&C Component (Runtime) | Deployment Node (Hardware/Host) | Architectural Notes & Invariants |
| --- | --- | --- | --- |
| `web` (`pages`, `motion-ui`, `api-client`) | **Web SPA** | Node 1: Client Device (Browser) | Runs client-side; stores JWT in memory only; attaches `AbortController` to cancellable requests. |
| `http` (`routes`, `middleware`, `health`) | **HTTP Pipeline** | Node 2: Application Host (Node.js) | Single ingress; enforces `requestId`, rate limit, JWT auth, RBAC, and Zod request validation. |
| `auth`, `accounts` | **Identity** | Node 2: Application Host (Node.js) | Handles `bcrypt` verification, login throttling, DB sessions, and Admin-only account/password resets. |
| `academic`, `access` | **Academic & Access** | Node 2: Application Host (Node.js) | Enforces 30-student cap, clash-free timetables, and builds SQL `Scope` filters per actor. |
| `attendance` | **Attendance** | Node 2: Application Host (Node.js) | Executes atomic bulk `PUT` with `SELECT FOR UPDATE`, `version` check, and 7-day teacher edit window. |
| `assessment`, `progress` | **Assessment & Progress** | Node 2: Application Host (Node.js) | Manages draft/publish assessments, batch scores, and rolling attendance/grade progress summaries. |
| `support`, `followup` | **Support & Follow-Up** | Node 2: Application Host (Node.js) | Evaluates pure `SupportRule` strategies (`Absence`, `LowScore`, `ProgressDecline`) and case state machine. |
| `ai-assist` | **AI Assist** | Node 2: Application Host $\rightarrow$ Node 4: Cloud LLM | Strips all student PII before calling External LLM API over HTTPS with a hard $3\text{ s}$ timeout. |
| `dashboard`, `export` | **Reporting** | Node 2: Application Host (Node.js) | Runs $\le 10$-query aggregate dashboards and streams sanitized, cancellable CSV exports ($\le 10,000$ rows). |
| `audit` | **Audit** | Node 2: Application Host (Node.js) | Appends immutable audit entries inside the caller's active database transaction (`DD-09`). |
| `repositories`, `tx-manager`, `pool` | **Data Access** | Node 2: App Host $\rightarrow$ Node 3: DB Server | Manages `mysql2` pool (max 10), ACID transactions, and `KILL QUERY` on client cancellation. |
| `darb`, `darb_test` | **MySQL** | Node 3: Database Server (MySQL 8.4) | Enforces PK/FK/UK/`CHECK` invariants and composite indexes (`Q1`–`Q10`). |
| `migrate`, `seed`, `reset`, `ci` | **Ops & CI** | Node 2 (CLI) / Node 5 (GitHub Actions) | Executes deterministic schema migrations, synthetic seeding, and automated regression suites. |

---

## 16. Quality Attribute Visual Proofs (Cropped Architecture Highlights)

Each block below isolates the exact architectural slice from Diagrams `F2`–`F7` responsible for achieving each quality attribute, paired with its proof bullets (for Word/PDF export, crop the corresponding region from your Draw.io exports and place beside each explanation).

### 16.1 Security Proof (`ASR01`, `ASR06`)
* **Cropped Diagram Highlight:** `[Web SPA] --(JWT + HttpOnly Cookie)--> [HTTP Pipeline: Auth & RBAC Guard] --> [AccessPolicy.scopeFor(actor)] --> [MySQL: WHERE scope_predicate]` (from `F6` & `SD-05`).
* **How this slice achieves Security:**
  * **Zero Frontend Trust:** Every request passes through the `HTTP Pipeline` middleware before reaching any feature module; routes without a declared permission fail CI (`SEC-01`).
  * **SQL-Level Scope Isolation:** `AccessPolicy.scopeFor(actor)` injects `department_id` or `teacher_id` directly into SQL `WHERE` clauses (`DD-06`), while `/me/*` student endpoints derive `student_id` solely from the verified JWT `sub` (`DD-07`).
  * **Admin Credential Control & PII Guard:** Admin password resets revoke rows in `SESSIONS` immediately, and `AI Assist` strips student names/codes before external HTTPS calls (`DD-17`).

### 16.2 Reliability & Availability Proof (`ASR02`, `ASR09`)
* **Cropped Diagram Highlight:** `[AttendanceService] --> [TransactionManager: BEGIN / SELECT FOR UPDATE / COMMIT or ROLLBACK] --> [ATTENDANCE_RECORDS + AUDIT_LOGS]` & `[GET /health + Pool Auto-Reconnect]` (from `F5`, `F6`, `SD-02`).
* **How this slice achieves Reliability & Availability:**
  * **All-or-Nothing Atomicity:** Bulk attendance saves and audit entries share one database transaction (`DD-09`); any validation or DB fault triggers `ROLLBACK` (`AS-09`), while the UI preserves unsaved grid rows (`AVL-03`).
  * **Idempotency & Concurrency Control:** `SELECT FOR UPDATE`, `UNIQUE (session_id, student_id)`, and `version` prevent duplicate rows on double-clicks (`200`) and block silent overwrites (`409`).
  * **Fast Detection & Recovery:** `GET /health` probes MySQL within $200\text{ ms}$, the pool auto-reconnects within $30\text{ s}$ of DB restart, and `AbortController` + `KILL QUERY` cleanly cancels stalled exports.

### 16.3 Performance & Scalability Proof (`ASR03`, `ASR08`)
* **Cropped Diagram Highlight:** `[Reporting / Dashboard] --> [Data Access: Aggregate SQL (<=10 queries, LIMIT 10/50)] --> [MySQL Composite Indexes Q1..Q10]` (from `F6`, `F7`, `SD-03`).
* **How this slice achieves Performance & Scalability:**
  * **Bounded Payloads & Query Budget:** Dashboards execute $\le 10$ SQL `COUNT`/`GROUP BY` queries returning $\le 100\text{ KB}$ (`PERF-03`), and all list endpoints enforce pagination ($\le 50$ rows, `SCL-01`).
  * **Covering Indexes & Single-Roundtrip Writes:** Composite indexes (`Q1`–`Q10`) eliminate full table scans (`SCL-04`), while multi-row `INSERT ... ON DUPLICATE KEY UPDATE` commits 30 attendance rows in one roundtrip (`PERF-02`).

### 16.4 Modifiability & Testability Proof (`ASR04`, `ASR05`, `ASR10`)
* **Cropped Diagram Highlight:** `[SupportService] o-- [<<interface>> SupportRule: AbsenceRule | LowScoreRule | ProgressDeclineRule] & [<<interface>> Clock / LLMGateway]` (from `F3` & `F5`).
* **How this slice achieves Modifiability & Testability:**
  * **Strategy & Adapter Isolation:** Adding a new support rule requires implementing one pure-function `SupportRule` class (`<= 30 min`, `AS-06`) with zero DB/HTTP imports (`>= 90%` branch coverage, `TST-01`).
  * **Deterministic Time & Sandbox:** Injecting `Clock` and targeting `darb_test` allows date-window rules and fault-injected rollbacks to run deterministically in `npm test <= 3 min`.

### 16.5 Usability Proof (`ASR07`)
* **Cropped Diagram Highlight:** `[Web SPA: Roster Grid ("Mark all present" + Status Pills) + Slide-Over Evidence Drawer + Animated Progress Bars] <--> [Shared Zod Validation]` (from `F2` & `SD-03`).
* **How this slice achieves Usability:**
  * **Minimal Clicks & Spatial Continuity:** Default `Present` + `"Mark all present"` reduces 30-student attendance marking to exception clicks ($\le 120\text{ s}$), while the slide-over evidence drawer lets Head Teachers inspect flag proof without losing dashboard context (`USE-04`).
  * **Immediate Contextual Help:** Shared Zod schemas surface field-specific errors within $\le 200\text{ ms}$ (`USE-03`).

---

## 17. Applied Patterns, Tactics & Design Rationale Table

### 17.1 Summary of Applied Patterns & Architectural Tactics
* **Architectural & Design Patterns:** Layered Architecture (`F2`), Modular Monolith (`F3`), Repository & Unit-of-Work (`F5`, `F6`), Strategy Pattern (`SupportRule`), Adapter Pattern (`LLMGateway`), Allowlist DTOs (`SD-05`).
* **Quality Tactics (Bass et al. Ch. 5–11):**
  * *Availability/Reliability:* Transactions & Rollback, Sanity Checking, Exception Prevention (DB constraints), Ping/Echo (`/health`), Graceful Degradation (per-widget errors & AI fallback), Cooperative Cancellation (`KILL QUERY`).
  * *Security:* Authenticate/Authorize Actors, SQL-Level Scope Limiting, Exposure Limiting (`/me` endpoints), Salted One-Way Hashing (`bcrypt`), Credential Throttling (`429`), Session Revocation, Transactional Auditing.
  * *Performance/Scalability:* Batch/Bulk Operations, Composite Indexing (`Q1`–`Q10`), Query & Payload Bounding (`LIMIT 50`), Connection Pooling with Queue Bounds.
  * *Modifiability/Testability:* Semantic Coherence, Encapsulation, Acyclic Dependency Restriction, Defer Binding (runtime rule settings), Pure Functions, Injected `Clock`, Isolated Test Sandbox (`darb_test`).
  * *Usability:* Support User Initiative (Cancel, Undo dismissal, Aggregate bulk mark), Support System Initiative (truthful loading/saving/error state model, animated progress indicators).

### 17.2 Design Rationale Table (Major Architectural Decisions)

| Decision & Location | Why Chosen & Assumptions | Rejected Alternatives | Tradeoffs & Risks |
| --- | --- | --- | --- |
| **ADR-01: Modular Monolith** (`F2`, `F3`, `F6`) | 4-person student team on fixed React/Node/MySQL stack; keeps cross-module writes (e.g., attendance + audit) in one local ACID transaction with zero network hop. Assumes single-school demonstration scale. | Microservices over REST/Message Bus. | **Tradeoff:** Modules share one Node.js runtime memory space. **Risk:** Accidental tight coupling—mitigated by CI dependency checks (`MOD-01`). |
| **ADR-02: SQL-Injected Scope + `/me` Endpoints** (`access`, `SD-05`) | Guarantees out-of-scope rows are never read, keeping pagination counts and CSV exports accurate (`DD-06`). Assumes verified JWT `sub` and `role` on every request. | Frontend route guards only; post-query filtering in Node.js memory. | **Tradeoff:** Repository queries must accept a `Scope` object. **Risk:** Forgetting scope on a new query—mitigated by mandatory negative scope tests (`SEC-02`). |
| **ADR-03: 15-min JWT + DB-Backed Refresh Cookie** (`auth`, `SESSIONS`, `SD-01`) | Enables instant logout and immediate session revocation when Admin resets a password (`DD-05`), while keeping Node.js stateless (`SCL-03`). Assumes same-origin HTTPS/HTTP deployment. | In-memory Express sessions; rotating refresh tokens without grace window. | **Tradeoff:** One indexed PK lookup per request (`Q10`, $<1\text{ ms}$). **Risk:** Cookie CSRF—mitigated by `SameSite=Strict` + `X-Requested-With` header. |
| **ADR-04: Idempotent Bulk `PUT` with Row Lock** (`attendance`, `SD-02`) | Saves 30 students in one roundtrip (`P95 <= 800 ms`), handles double-clicks safely (`200` on 0 diff), and prevents concurrent overwrites (`409`). Assumes max 30 students/section. | 30 separate `POST`/`PATCH` calls; pessimistic UI locks held across think time. | **Tradeoff:** Slightly more diffing logic inside `AttendanceService`. **Risk:** Lock contention if two users edit the exact same session simultaneously—mitigated by short transaction duration. |
| **ADR-05: Pure-Function Strategy Rules + Rolling Progress** (`support`, `progress`, `F5`) | Keeps flag evaluation 100% explainable (`AS-11`), fast to test (`>= 90%` branch coverage in $<5\text{ s}$), and easy to extend (`AS-06`) while adding longitudinal student trends (`FIX-03`). | Black-box ML predictive scoring; background cron jobs that materialize stale flags. | **Tradeoff:** Candidates are aggregated on read via indexed SQL (`Q5`, `Q6`). **Risk:** Query cost at large scale—mitigated by composite indexes and `LIMIT 10` dashboard caps. |
| **ADR-06: Admin-Only Password Reset & Profile Custody** (`accounts`, `FIX-04`) | Eliminates email/SMS token infrastructure while ensuring strict school accountability and immediate session revocation on credential changes (`FR32`). | Self-service email password reset links. | **Tradeoff:** Users must contact the school Admin for password resets. **Risk:** Admin bottleneck in huge districts—acceptable and realistic for a single-school deployment. |
| **ADR-07: PII-Stripped, Timeout-Bounded `AI Assist`** (`ai-assist`, `SD-06`) | Enhances staff productivity (action-plan drafts & NL search) without risking student privacy or system availability (`DD-17`). Assumes external LLM latency can spike. | Sending raw student records to LLM; making AI mandatory for case creation. | **Tradeoff:** AI suggestions use anonymized student placeholders (`Student A`). **Risk:** External LLM outage—mitigated by $3\text{ s}$ timeout and graceful UI fallback. |

---

## 18. Variability Guide (Extension Points & Developer Rules)

DARB exposes four explicit **Variation Points** designed for safe future evolution without altering core persistence or security:

1. **VP-01: Adding New Student Support Rules (`support/rules/`)**
   * *Extension Mechanism:* Implement the `SupportRule` interface (`key`, `defaultParams()`, `evaluate(evidence, params)`).
   * *Developer Contract:* Must be a **pure function** (zero SQL, HTTP, or `Date.now()` calls—use injected `Clock`), include boundary unit tests (`threshold - 1`, `threshold`, `threshold + 1`), and attach human-readable evidence with a non-diagnosis disclaimer.
2. **VP-02: Swapping or Extending AI Providers (`ai-assist/gateways/`)**
   * *Extension Mechanism:* Implement `LLMGateway.complete(anonymizedPrompt, timeoutMs)` (e.g., switching between Groq, OpenAI, or local Ollama).
   * *Developer Contract:* Must pass all inputs through `PIIStripper` first, enforce `timeoutMs <= 3000`, validate LLM JSON output against a strict Zod schema, and map failures to `AIUnavailable` so the UI degrades cleanly.
3. **VP-03: Adding New Export Formats (`export/formatters/`)**
   * *Extension Mechanism:* Implement `ReportFormatter` (e.g., adding XLSX or PDF alongside CSV).
   * *Developer Contract:* Must consume the already-scoped SQL stream from `ExportRepository`, enforce the 10,000-row cap, sanitize formula prefixes, and invoke `AuditService.record()` *before* releasing bytes to the client.
4. **VP-04: Localization & RTL Layout Adaptation (`web/i18n/` & `motion-ui/`)**
   * *Extension Mechanism:* Add Arabic (`ar-EG`) locale dictionaries and toggle `dir="rtl"` on the root HTML container.
   * *Developer Contract:* Use CSS logical properties (`margin-inline`, `padding-inline`, `inset-inline-end` for the slide-over evidence drawer) and respect `prefers-reduced-motion`.

---

## 19. Requirements Traceability Matrix (RTM)

| BG / ASR ID | Requirement Summary | Applied Pattern / Tactic | Architectural Module(s) | Verification Artifact / Test |
| --- | --- | --- | --- | --- |
| **BG01 / ASR02, ASR07** | Record 30-student attendance in $\le 2\text{ min}$; bulk save P95 $\le 800\text{ ms}$ | Bulk Transaction, Optimistic `version`, Roster Grid (`Mark all present`) | `web`, `attendance`, `repositories` | Timed usability task (`AS-02`); `k6` load test (`AS-13`) |
| **BG02 / ASR03, ASR04** | Inspect explainable flags & progress trends in $\le 3$ interactions; dashboard P95 $\le 1\text{ s}$ | Strategy Pattern (`SupportRule`), Aggregate SQL ($\le 10$ queries), Slide-over Drawer | `support`, `progress`, `dashboard`, `web` | `k6` dashboard benchmark (`AS-14`); 5-tester walkthrough (`AS-11`) |
| **BG03 / ASR02** | Enforce attendance, score, 30-student cap & clash-free timetable invariants | Composite FKs, `UNIQUE` keys, `CHECK` constraints, `SELECT FOR UPDATE` | `academic`, `attendance`, `assessment`, `MySQL` | Negative validation & rollback suite (`AS-09`, `AS-10`) |
| **BG04 / ASR04** | Accountable follow-up case lifecycle (`Open` $\rightarrow$ `Closed`/`Cancelled` with note) | State Machine, Transactional Audit, AI Action-Plan Draft (`LLMGateway`) | `followup`, `ai-assist`, `audit` | Case transition & blank-note rejection tests (`REL-05`, `SD-04`) |
| **BG05 / ASR07** | Easy to learn ($\ge 4/5$ unaided, SUS $\ge 68$), inline errors $\le 200\text{ ms}$, accessible visuals | Shared Zod Validation, Accessible Motion UI, Truthful State Model | `web`, `kernel` | 5-user SUS evaluation (`USE-01`) & invalid input suite (`USE-03`) |
| **BG06 / ASR10** | Add/modify support rules in $\le 30\text{ min}$ without touching core persistence | Modular Monolith, Acyclic DAG, Strategy Pattern, Runtime Settings | `support`, `kernel` | Timed rule-addition exercise (`AS-06`) & CI dependency check (`MOD-01`) |
| **BG07 / ASR05** | Reproducible schema, deterministic seed, automated tests $\le 3\text{ min}$ | Knex Migrations, Seeded RNG, Injected `Clock`, `darb_test` Sandbox | `ops`, `kernel`, `CI` | Clean-machine setup (`AS-17`) & GitHub Actions `npm test` (`AS-08`) |
| **BG08 / ASR01, ASR06, ASR08** | Zero cross-student/dept leaks; Admin password resets; safe CSV exports; no PII to AI | RBAC + SQL `Scope`, `/me` JWT endpoints, `bcrypt`, Session Revoke, PII Stripper | `http`, `auth`, `accounts`, `access`, `export`, `ai-assist` | 40+ cross-role/scope negative tests (`AS-04`, `AS-05`, `AS-15`, `AS-16`) |

---

## 20. Live System Execution Flows & Architecture Mapping

*(Note: Insert actual application screenshots into each numbered placeholder below when compiling the final PDF).*

### Flow 1: Authentication & Admin Account / Password Governance (`FR01`, `FR02`, `FR32`, `SEC-04`)
1. **Screenshot 1.1 – Login Screen (`/login`):**
   * *System Execution:* User enters credentials and clicks Sign In. `Web SPA` posts to `POST /auth/login`. `HTTP Pipeline` validates input via Zod; `Identity` checks `LOGIN_ATTEMPTS` ($<5$ failures in 15 min), verifies `bcrypt` hash, inserts a `SESSIONS` row, and returns a 15-minute JWT + `HttpOnly SameSite=Strict` refresh cookie (`AS-15`).
2. **Screenshot 1.2 – Admin User Management & Password Reset Modal (`/admin/users`):**
   * *System Execution:* When a teacher or student needs a password reset or profile update, the Admin submits `POST /admin/users/{id}/reset-password`. `Identity` updates `password_hash`, revokes all active rows in `SESSIONS` for that user, reassigns open cases if a teacher is disabled (`followup`), and writes an `AUDIT_LOGS` entry in one transaction.
3. **Screenshot 1.3 – Throttled Login & Unauthorized Admin Route Rejection:**
   * *System Execution:* A 6th consecutive failed login triggers `HTTP 429 Too Many Requests` (`SEC-04`); a non-Admin requesting `/admin/users` is blocked at `HTTP Pipeline` with `HTTP 403 Forbidden` before touching `Data Access`.

### Flow 2: Teacher Attendance Recording & Validation (`FR09`–`FR12`, `PERF-01`, `PERF-02`, `REL-01`)
1. **Screenshot 2.1 – Teacher Dashboard & Scheduled Section Selection (`/dashboard/teacher`):**
   * *System Execution:* `Reporting` executes $\le 10$ indexed SQL queries scoped to `actor.userId`, displaying today's scheduled timetable slots and animated attendance completion bars (`PERF-03`).
2. **Screenshot 2.2 – Interactive 30-Student Attendance Roster Grid (`/sections/12/attendance/2026-12-07/2`):**
   * *System Execution:* `GET` loads the 30 enrolled students in $<500\text{ ms}$ (`PERF-01`). Teacher clicks `"Mark all present"`, toggles 2 students to `Absent` and `Late` using animated status pills, and clicks **Save**.
3. **Screenshot 2.3 – Atomic Commit Confirmation & Post-7-Day Lock Guard:**
   * *System Execution:* `PUT` locks the session row (`SELECT FOR UPDATE`), writes the changed `ATTENDANCE_RECORDS` and `AUDIT_LOGS` rows atomically (`REL-01`), and transitions the button from `"Saving..."` ($\le 100\text{ ms}$) to `"Saved"` upon `HTTP 200` (`PERF-02`). Attempting to edit a session older than 7 days displays a clear policy lock banner (`403`) directing the teacher to the Head Teacher.

### Flow 3: Assessments, Longitudinal Progress & Student Self-Service Portal (`FR14`–`FR16`, `FR24`, `FR34`, `SEC-03`)
1. **Screenshot 3.1 – Teacher Assessment Score Entry & Publish Action (`/assessments/45/scores`):**
   * *System Execution:* Teacher enters batch scores (inline Zod validation rejects negative or $> \text{maxScore}$ entries within $200\text{ ms}$, `USE-03`) and clicks **Publish**, setting `published_at` and writing an audit record.
2. **Screenshot 3.2 – Student Portal: My Progress & Published Grades (`/me/progress`):**
   * *System Execution:* Authenticated student opens `/me/progress`. `Assessment & Progress` queries records strictly using `actor.userId` from the JWT (`DD-07`), rendering animated attendance/grade progress bars, punctuality status, and published scores with **zero** staff-only notes (`USE-05`).
3. **Screenshot 3.3 – Cross-Student Parameter Tampering Blocked (`HTTP 422 / 403`):**
   * *System Execution:* Appending `?studentId=102` to `/me/progress` is rejected by the strict Zod schema (`422`), proving `AS-04`.

### Flow 4: Head Teacher Support Flags, Evidence Drawer, AI Assist & Follow-Up Cases (`FR17`–`FR20`, `FR31`, `FR39`)
1. **Screenshot 4.1 – Head Teacher Department Dashboard & Slide-Over Flag Evidence Drawer:**
   * *System Execution:* Clicking a flagged student smoothly slides open `"Why this flag appeared"`, displaying the triggered rule (`AbsenceRule` or `ProgressDeclineRule`), date window, observed count vs. threshold, underlying records, and the non-diagnosis disclaimer (`AS-11`).
2. **Screenshot 4.2 – AI Assist Action-Plan Draft & Graceful Fallback:**
   * *System Execution:* Clicking **"Draft Action Plan"** invokes `POST /ai/draft-action-plan`; `AI Assist` strips all student PII and retrieves 3 suggested pedagogical steps within $3\text{ s}$ (`SD-06`). Under simulated timeout, the UI displays a non-blocking fallback notice while keeping the case creation form active.
3. **Screenshot 4.3 – Follow-Up Case Closure / Cancellation with Mandatory Note & Cancellable CSV Export:**
   * *System Execution:* Attempting to set a case to `Closed` or `Cancelled` with an empty note triggers an inline `HTTP 422` validation error (`REL-05`). Exporting department attendance to CSV streams sanitized rows (`=,+,-,@` neutralized) with an active **Cancel** button (`AbortController` + `KILL QUERY`) and logs the export in `AUDIT_LOGS` (`AS-16`).

---

## 21. External Specialist Review (System Discussion Feedback)

*(Complete the fields below after conducting your recorded LinkedIn specialist walkthrough per Phase 3 Section 8).*

* **Specialist Full Name:** `[Insert Specialist Name]`
* **Job Title & Company:** `[e.g., Senior Software Architect at ...]`
* **LinkedIn Profile URL:** `[https://www.linkedin.com/in/...]`
* **Discussion Recording Link (Google Drive):** `[Insert Google Drive Link to Recorded Discussion Clip]`

### Summary of Specialist Evaluation & Team Response
* **Key Architectural Strengths Noted:**
  * Strong alignment between quality attribute scenarios (`AS-01`–`AS-17`) and concrete database/code mechanisms (SQL-injected `Scope`, single-transaction `AUDIT_LOGS`, and pure-function `SupportRule` strategies).
  * Disciplined boundary around `AI Assist` (strict PII stripping, $3\text{ s}$ timeout, and keeping deterministic rules as the source of truth).
* **Suggested Improvements & Edge Cases Raised:**
  * `[Record specific feedback from your meeting—e.g., adding composite index verification in CI or refining progress trend windows]`
* **Team's Architectural Response:**
  * `[Record how the team addressed or documented the specialist's recommendation]`

---
*End of Document – DARB (Teamora) Phase 1–3 Final Architecture Report.*