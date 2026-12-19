<div align="center">
  <img src="frontend/public/brand/wilson-comando.png" width="132" alt="Wilson Comando" />
  <h1>Wilson Comando — Cloud Edition</h1>
  <p><strong>Institutional organization · Serverless TypeScript · Human-controlled automation</strong></p>
  <p>Next.js 16 · React · Node.js 24 · Supabase Auth · PostgreSQL 17 · Vercel</p>
</div>

This branch is the anonymized source reference for the cloud edition of Wilson Comando, a Portuguese-language personal organizer designed around school leadership workflows. The original Java/Spring Boot application remains available on [main](https://github.com/wilsonjr-create/WILSON-COMANDO/tree/main), with its own local installation and engineering evidence.

**Privacy boundary:** the operational deployment is not a public demo. No production project identifiers, credentials, real portal destinations, user identities, operational documents or database exports are included. The public edition uses generic, disabled-by-default external portals.

## Capabilities

- Dashboard, calendar, upcoming commitments and 48-hour agenda alerts.
- Meeting agendas and minutes; finalization and immutable historical snapshots.
- Personnel registration, duty schedules, conflict checks and educational activity planning.
- Authenticated document upload/download (PDF, DOCX and XLSX), with type checks, quotas and audit records.
- Original Portuguese-language command interpreter for new events and personnel. It proposes a draft; users review the fields and save explicitly. It does not send prompts to an external LLM, install a model or execute arbitrary commands.
- Session-based authentication, server-side authorization, audit history and accessible responsive interface.

## Architecture

```mermaid
flowchart LR
  U["Browser / commander"] -->|HTTPS + session| N["Next.js on Vercel"]
  N -->|Credential verification| A["Supabase Auth"]
  N -->|TLS / restricted role| P[("PostgreSQL / private wc schema")]
  N --> I["Deterministic Portuguese interpreter"]
  I -->|Draft only| U
  P --> L["Audit triggers and session records"]
```

The cloud backend runs as Next.js Route Handlers; the Spring Boot process, local Docker engine and Ollama are not required at runtime. Unlike the optional local model on main, the cloud assistant is a deterministic natural-language interpreter for a constrained domain.

## Run and verify

See [Cloud architecture and setup](docs/CLOUD-ARCHITECTURE.md) for the environment contract, fresh-project provisioning and deployment boundaries.

Run isolated checks from the frontend folder with Node.js 24:

```bash
cd frontend
npm ci
node tests/cloud-auth-contract.cjs
node tests/cloud-assistant-contract.cjs
npm install --no-save --package-lock=false @electric-sql/pglite@0.3.14
node tests/cloud-business-contract.cjs ./node_modules/@electric-sql/pglite
node tests/cloud-documentos-contract.cjs ./node_modules/@electric-sql/pglite
npm run build
```

These checks use simulated authentication dependencies and a disposable in-memory PostgreSQL engine for business and document integration. They do not require a live Supabase project or modify production data. A real sign-in requires a separately configured Supabase project.

## Verification evidence

The cloud release was accepted on 19 December 2026 after successful local build, 26 authentication checks, 21 assistant checks, eight business integration groups and eight document integration groups. The live deployment was reached over HTTPS; protected unauthenticated routes rejected access and the owner signed in and exercised the application. This is engineering evidence, not a security certification or an uptime guarantee. The original local edition's 312 contract checks and 150 Java tests are separate and are not presented as cloud test counts.

## Repository

- `frontend/src` — UI, API routes and server-only business/authentication modules.
- `frontend/tests` — isolated contract and integration suites.
- `cloud-db` — ordered schema and session/document migrations for a new project only.
- `docs` — cloud architecture, security, setup and validation boundary.

Maintainer: **Wilson Wanderley — Full Stack Developer**.

No reuse license is provided at this time. Public source is for technical review; contact the maintainer for permission to reuse.
