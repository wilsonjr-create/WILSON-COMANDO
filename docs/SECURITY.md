# Security and privacy

## Threat model and controls

| Boundary | Control | Limit |
| --- | --- | --- |
| Browser → frontend | Same-origin API proxy, session cookie, contextual error handling | Browser extensions may alter DOM; UI alone is not trusted |
| Frontend → backend | Backend policy enforcement, CSRF validation, restricted endpoints | Do not expose local services to arbitrary remote clients |
| Backend → PostgreSQL | Separate migration/runtime roles, schema-scoped privileges | DBA access remains powerful; least privilege is not immutability |
| Assistant → application | Constrained proposal format, controlled failures, manual confirmation | Model output may be inaccurate and must be reviewed |
| Audit → operator | Read-only history views, actor and timing information | Logs are not a substitute for independent tamper-evident storage |

Authentication uses a server-side session and the commander profile. The account bootstrap is controlled by environment configuration rather than a fixed credential in source. The local verifier disables bootstrap during the integration test run and provisions a fresh disposable account only for the demo.

## Credentials

Never commit or share `.env` files, credential exports, database dumps, application logs, generated build output, local launcher configuration or developer-specific paths.

The public verification script generates distinct ephemeral database credentials, passes them within child process environments and provisions roles without placing actual secret values in repository files. Example variables are descriptive and do not provide a usable default password.

Public-facing configuration for external portals is not a secret store. It is included in the browser build when configured.

## Public edition

The source snapshot removes the customer school name, official emblem, and real external portal destinations. It retains the application identity and generic functionality. The public repository is not presented as an official government or school service.

The preliminary export used a positive file allowlist and heuristic secret checks. Heuristics cannot prove the absence of all sensitive information; review the exact staged files and image assets before any push. Do not import historical commits, private release packages or backup directories into the public repo.

## Reporting

For now, report suspected security issues privately to the maintainer via GitHub's private vulnerability reporting feature if enabled, or use an agreed private communication channel. Do not include real student or personnel records, passwords, tokens or full dumps in public issues.

This project has not received an independent penetration-test or formal security certification.
