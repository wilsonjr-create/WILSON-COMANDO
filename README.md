<div align="center">
  <img src="frontend/public/brand/wilson-comando.png" alt="Wilson Comando" width="132" />
  <h1>Wilson Comando</h1>
  <p><strong>Institutional management · Local & cloud editions · Human-controlled automation</strong></p>
  <p>A full-stack operations platform for school leadership and administrative coordination.</p>
  <img alt="Java 25" src="https://img.shields.io/badge/Java-25-ED8B00?style=flat-square&logo=openjdk&logoColor=white" />
  <img alt="Spring Boot 4" src="https://img.shields.io/badge/Spring%20Boot-4-6DB33F?style=flat-square&logo=springboot&logoColor=white" />
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-171717?style=flat-square&logo=nextdotjs" />
  <img alt="PostgreSQL 17" src="https://img.shields.io/badge/PostgreSQL-17-4169E1?style=flat-square&logo=postgresql&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" />
  <img alt="Local AI" src="https://img.shields.io/badge/AI-Local%20Ollama-731D35?style=flat-square" />
</div>

> **Public portfolio edition.** This source snapshot is anonymized: no school identity, operational records, production passwords, administrator account, official portal destinations, or database exports are distributed. It is independent of the institutional installation.

## Choose an edition

| Edition | Runtime | Assistant | Source |
| --- | --- | --- | --- |
| Local (this branch) | Java 25, Spring Boot 4, Next.js 16, PostgreSQL 17 | Optional local Ollama model | [Local development](docs/LOCAL-DEVELOPMENT.md) |
| Cloud (1.0.0) | Next.js 16 Route Handlers, Node.js 24, Vercel, Supabase Auth and PostgreSQL | Original rule-based Portuguese interpreter for event and personnel proposals; no external LLM | [Cloud source and README](https://github.com/wilsonjr-create/WILSON-COMANDO/tree/cloud/1.0.0) · [Cloud architecture, setup and validation](https://github.com/wilsonjr-create/WILSON-COMANDO/blob/cloud/1.0.0/docs/CLOUD-ARCHITECTURE.md) |

The cloud edition was deployed and accepted on 19 December 2026. Its isolated validation passed **26/26 authentication checks**, **21/21 assistant checks** and **16/16 integration groups**, plus the Next.js build. The public cloud reference replaces operational portal configuration with generic, disabled-by-default destinations. It has no private environment configuration or real user records. The operational deployment is intentionally not linked; screenshots depict a disposable local demo, not production.

The remaining sections of this README describe the original local edition and its independent verification evidence.

## Overview

Wilson Comando centralizes agenda management, meeting records, personnel duty schedules and educational planning within a single dashboard. It is designed for a local deployment with a clear operational experience, including for users who are not developers.

The application was developed against a real operational brief. The release workflow includes a clean installation rehearsal, but the public edition has its own validation boundary. Institutional deployment and acceptance are separate from source-code publication.

## Product capabilities

| Module | Capability |
| --- | --- |
| Dashboard & agenda | Calendar, upcoming commitments, categories, reminders and event lifecycle |
| Meeting management | Agendas, minutes, participant records, finalization and printable documents |
| Duty schedules | Personnel records, planned shifts, conflict checks and date-based summaries |
| Educational planning | Annual activity calendar, completion and cancellation states |
| Local AI assistant | Natural-language event proposals; human review before any event is saved |
| Authentication | Commander account, session-based authentication and CSRF protection |
| Audit trail | Read-only views of recorded business changes and authentication activity |
| External portals | Optional, configurable HTTPS destinations with no embedded sign-in |
| Accessibility | Responsive Portuguese interface and optional animated background with reduced-motion support |

## Architecture

```mermaid
flowchart LR
    U["Commander / browser"] --> F["Next.js 16<br/>UI and API proxy"]
    F --> B["Spring Boot 4<br/>Java 25"]
    B --> P[("PostgreSQL 17<br/>schema wc")]
    B -. "optional proposal request" .-> O["Ollama<br/>local model"]
    B --> A["Audit functions and records"]
    A --> P
```

The UI communicates with same-origin API routes. The backend owns authentication, authorization, validation, business rules and persistence. AI responses are proposals rather than executable operations.

The production-oriented Windows distribution supports a launcher and backup workflow; those installation artifacts and any local configuration are not shipped in this anonymized source repository.

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 16, React, TypeScript, CSS, Turbopack |
| Backend | Java 25, Spring Boot 4, Spring Security, Spring Data JPA, JDBC |
| Persistence | PostgreSQL 17, Flyway migrations V1–V7 |
| Local AI | Ollama, optional Qwen instruction model |
| Test suite | Maven, JUnit integration tests, Node contract tests |
| Operations | Docker for local PostgreSQL, SHA-256 verified distribution and backup workflow (institutional release) |

## Run locally

Requirements: Java 25, Node.js 24, npm, a local Docker engine and the `postgres:17` image. The full verification uses no existing application database.

```bash
docker pull postgres:17
node scripts/verify-local.cjs
```

To start an empty, disposable local demo:

```bash
node scripts/verify-local.cjs --demo
```

The demo provides a temporary account and uses ports **13010** (UI) and **18085** (backend). Open the browser at `http://localhost:13010` to sign in. It provisions PostgreSQL on a separate random loopback port. The command prints the temporary sign-in details only in the local terminal. Use fictional data; stopping the demo destroys its disposable database. The optional AI service is disabled during this demo.

See [Local development](docs/LOCAL-DEVELOPMENT.md) for prerequisites, verification and limitations.

## Repository structure

```text
wilson-comando/
├── backend/       Java application, Flyway migrations and integration tests
├── frontend/      Next.js application and owned branding
├── tests/         Frontend and proxy contract suites
├── scripts/       Isolated local verification and demo entry point
├── docs/          Architecture, setup, security and validation
└── compose.yaml   Source development infrastructure; review before use
```

## Security and data handling

- Local database access, distinct runtime and migration roles, and no default production credentials.
- Same-origin proxying, server-side authorization and session/CSRF validation.
- No direct AI execution route; requests that produce a valid proposal still require human confirmation.
- Accidental secret and artifact exclusion during public snapshot creation.
- Public source excludes private configuration, backups, operational logs, actual school identity and production records.

See [Security](docs/SECURITY.md). These controls and tests are not an independent security certification.

## Engineering evidence

The original institutional development environment reported **150/150 backend tests passed**, **21/21 AI-active checks**, **15/15 AI-unavailable checks**, verified backup and isolated recovery, and a successful clean installation rehearsal. The anonymized frontend was also compiled and exercised against nine contract suites in a separate development environment.

The actual public-source Windows checkout was independently verified on 2026-12-19: **Next.js production build and 312/312 frontend/proxy contract checks across nine suites**, plus **150/150 backend Maven tests** against a separate PostgreSQL 17 database. All seven migrations were applied; the disposable database and its anonymous volume were removed. See [Validation](docs/VALIDATION.md) for evidence scope and remaining gates.

## Documentation

| Document | Content |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | Components, API boundaries, persistence and design decisions |
| [Local development](docs/LOCAL-DEVELOPMENT.md) | Reproducible local verification and disposable demonstration |
| [Security](docs/SECURITY.md) | Trust boundaries, credentials, sessions and AI safety |
| [Validation](docs/VALIDATION.md) | Test evidence, scope and acceptance gates |
| [Operations](docs/OPERATIONS.md) | Institutional release, backup strategy and recovery boundaries |

## Maintainer

**Wilson Wanderley — Full Stack Developer**

No reuse license is provided at this time. Contact the maintainer regarding permission to reuse the code. Public disclosure does not include an operational deployment, customer data or an institutional endorsement.
