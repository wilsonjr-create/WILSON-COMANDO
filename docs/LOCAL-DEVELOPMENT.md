# Local development and demonstration

## Prerequisites

- Java 25 JDK on PATH.
- Node.js 24 and npm.
- Local Docker engine (Docker Desktop or an equivalent local engine).
- The PostgreSQL 17 image: `docker pull postgres:17`.
- A local checkout of the anonymized repository. Do not place institution-specific configuration or real data in it.

Check the Docker licensing terms applicable to your organization before use: [Docker Desktop license](https://docs.docker.com/subscription-billing/desktop-license).

## Full local verification

Run from the repository root:

```bash
node scripts/verify-local.cjs
```

The verifier installs frontend dependencies with the lockfile, compiles the production frontend, executes nine frontend/proxy contract suites, provisions a new PostgreSQL 17 container with randomly generated credentials and a random loopback host port, and runs the Maven tests against that container.

The verifier checks database ownership, role privileges and Flyway versions before discarding only its own identified test container and anonymous volume. It refuses the original application database port (5544). It does not start, stop or migrate any previously existing database. Logs remain outside the repository and should not be committed or shared without review.

For only the frontend and its contracts:

```bash
node scripts/verify-local.cjs --frontend-only
```

For command-level simulated checks without Docker:

```bash
node scripts/verify-local.cjs --self-test
```

The backend integration suite uses a real database. Do not run a bare Maven test command against a database holding operational data.

## Disposable local demo

```bash
node scripts/verify-local.cjs --demo
```

This is a development demonstration, not an installer for actual school data. It builds the application from the public checkout, provisions a fresh database with restricted roles, creates one temporary commander account, and starts the UI at:

- Frontend: `http://localhost:13010` (use this hostname for sign-in; the frontend's same-origin check rejected the numeric loopback address in the verified Windows setup).
- Backend health: `http://127.0.0.1:18085/actuator/health`

The terminal displays the generated temporary login and password. Never paste them into an issue, README, screenshot, or shared chat. Create fictional records only. Press Ctrl+C in the demo terminal to shut down its own processes and remove its disposable container and volume. All demonstration records are intended to disappear.

The demo deliberately disables AI and does not install a launcher, backups, or additional services. Ports 13010 and 18085 must be available. The database uses an independent Docker-assigned loopback port.

If a process is interrupted before cleanup finishes, check the local Docker containers for the specific `wc-public-check-<token>` name shown in the console, and confirm the label `com.wilsoncomando.public-check` for that container before removing it. Never run a bulk container or volume prune for this purpose.

## Optional external links

The anonymized frontend uses these optional build-time variables:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_WC_ADMIN_PORTAL_URL` | Administrative portal |
| `NEXT_PUBLIC_WC_EDUCATION_PORTAL_URL` | Educational portal |

The sanitized default leaves them unset, so the corresponding buttons are disabled. Configured links must use HTTPS, without embedded credentials, query strings or fragments. Values are browser-visible; never place sensitive information in them.

The clean-source verifier refuses local `.env` files to prevent accidental reuse of an existing installation. Do not use a public demonstration to access institutional systems.

## Source configuration boundary

The repository contains the source-development Compose file for reference. Review its variables, ports and resource names before use. The commands above do not use it because a clean portfolio evaluation must remain independent from operational Docker resources.

The institutional release is a separate distribution with its own Windows installation instructions, optional local model, user-scoped configuration and scheduled backups.
