# System architecture

## Context and boundaries

Wilson Comando is an institutional management application organized as a modular Spring Boot backend and a Next.js frontend. The design favors transparent, independently testable boundaries instead of distributing a single-workstation workload across unnecessary microservices.

```mermaid
flowchart TB
    U["Authenticated user"] --> UI["Responsive Next.js UI"]
    UI --> PROXY["Same-origin API routes"]
    PROXY --> CTRL["Spring REST controllers"]
    CTRL --> AUTH["Session / CSRF / role enforcement"]
    CTRL --> SERVICE["Domain services and validation"]
    SERVICE --> DATA["JPA / JDBC"]
    DATA --> DB[("PostgreSQL 17")]
    SERVICE --> AI["Optional local Ollama"]
    AI -. "structured event proposal" .-> SERVICE
    SERVICE --> AUDIT["Audit recording"]
    AUDIT --> DB
```

The frontend is not a trusted authority for business changes. It forwards authenticated API requests and renders responses; the backend validates each operation. Local AI is optional and is never given direct write access to the database.

## Functional boundaries

| API family | Responsibility |
| --- | --- |
| `/api/v1/auth` | Session, sign-in, current account, sign-out and CSRF setup |
| `/api/v1/eventos` | Calendar records, filters, alerts and lifecycle actions |
| `/api/v1/pautas` | Meeting agenda/minutes and related state transitions |
| `/api/v1/militares` | Personnel records |
| `/api/v1/escalas` | Duty schedules and daily summaries |
| `/api/v1/pedagogico` | Educational planning |
| `/api/v1/auditoria` | Business change audit queries |
| `/api/v1/auditoria/acessos` | Authentication activity queries |
| `/api/v1/assistente/proposta-evento` | Local natural-language proposal generation |

These are API families, not a complete OpenAPI specification. The exact HTTP methods, payloads and response contracts are defined by the controllers and contract tests.

## PostgreSQL design

All application migrations are versioned under `backend/src/main/resources/db/migration`. The `wc` schema contains the application objects.

| Migration | Domain |
| --- | --- |
| V1 | Events |
| V2 | Users |
| V3 | Meeting records |
| V4 | Personnel and duty assignments |
| V5 | Educational activities |
| V6 | Business-change audit |
| V7 | Authentication-access audit |

```mermaid
erDiagram
    EVENTO ||--o| PAUTA : "meeting record"
    MILITAR ||--o{ ESCALA : "assigned shifts"
    USUARIO {
      string login
      string perfil
    }
    ATIVIDADE_PEDAGOGICA {
      string titulo
      string categoria
    }
    AUDITORIA {
      string modulo
      string acao
    }
    AUDITORIA_ACESSOS {
      string tipo
    }
```

The diagram presents conceptual relationships, not every column or database constraint. Flyway SQL is authoritative. Runtime and migration roles are separated. The public verifier provisions them in an isolated PostgreSQL container and explicitly rejects the original development database port.

## AI proposal workflow

```mermaid
sequenceDiagram
    actor User
    participant UI as Dashboard
    participant API as Proposal API
    participant Model as Local Ollama
    User->>UI: Request a commitment
    UI->>API: Authenticated request
    API->>Model: Constrained prompt
    Model-->>API: Candidate proposal
    API-->>UI: Validated proposal or controlled error
    UI-->>User: Review in the event form
    User->>UI: Confirm explicitly
    UI->>API: Normal event create operation
```

The assistant is optional. Validation and scope restrictions remain in the backend, and ordinary calendar use remains available when the model cannot respond.

## Engineering decisions

- Local-first deployment reduces dependence on external services for routine operation.
- Schema migrations establish a repeatable starting point without copying operational data.
- Business modules and audit trails are separated so activities remain inspectable.
- Generated meeting documents are printable rather than treated as digitally signed records.
- Public-source portability and confidential institutional deployment are distinct artifacts.
- A local demonstration uses disposable storage; it is not an operational environment.
