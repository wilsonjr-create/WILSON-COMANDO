# Validation and evidence

Testing evidence is scoped to the environment and source revision where it was observed. Simulation, real integration testing and operational acceptance are distinct gates.

## Institutional development baseline

| Area | Observed result | Scope |
| --- | --- | --- |
| Backend | 150/150 passing | Maven integration tests, original project |
| AI active | 21/21 passing | Real local assistant validation; read-only agenda comparison |
| AI unavailable | 15/15 passing | Real backend/frontend validation, controlled assistant error |
| Recovery | 14 checks passed | Real backup and isolated PostgreSQL restoration rehearsal |
| Scheduled backup | 20 simulated checks; 9 real backup checks; scheduler result 0 | Original Windows environment |
| Launcher | Open, stop, reopen; database remains available | Original Windows environment |
| Clean distribution | Build, 1,478 files checked, new database, V1–V7, login/logout | Real rehearsal of an earlier distribution before visual refinement |
| Animated background | Compile and simulated animation/accessibility checks; user visual acceptance | Visual refinement applied to source |

The baseline is historical evidence, not an assertion that a different snapshot or a customer's computer has passed these checks.

## Public source boundary

The public snapshot export was reported as successful on Windows:

- Explicit allowlist: 141 files.
- 31 excluded entries (files/directories; excluded directories were not traversed).
- Seven migrations detected; no business seed load detected.
- Real school identity and portal destinations removed.
- No old Git history copied.

The anonymized frontend passed a production build and nine contract suites in a separate development workspace. It used an available Next.js 16.x toolchain, not the final Windows environment.

## Public source verification — 2026-12-19

| Check | Status |
| --- | --- |
| Isolated verifier command contracts | 7/7 local simulated checks |
| Lockfile installation and production build on the actual public Windows checkout | PASS |
| Nine frontend/proxy contract suites on the actual public checkout | 312/312 PASS |
| Maven integration tests on an independent disposable PostgreSQL database | 150/150 PASS; 0 failures, errors or skipped |
| Flyway V1–V7 confirmed in the disposable database and cleanup | PASS |
| Isolated public demo and portfolio screenshots | PASS — local sign-in at localhost; actual desktop, tablet and mobile captures with empty demo data |
| Repository reuse license | No license selected; public source for review |
| Public Git index before push | 146 staged blobs checked against reviewed bytes; user-approved public push confirmed (not an exhaustive manual security audit) |

The Windows run concluded with `PUBLIC SOURCE VERIFICATION PASSED`. Contract suite results:

| Contract | Passed |
| --- | ---: |
| Agenda | 23/23 |
| Assistant | 51/51 |
| Authentication access audit | 51/51 |
| Business-change audit | 56/56 |
| Sign-in rate contract | 12/12 |
| Duty schedules | 31/31 |
| External portals | 7/7 |
| Meeting records | 26/26 |
| Educational planning | 55/55 |
| **Total** | **312/312** |

Run `node scripts/verify-local.cjs` from the repository root to reproduce verification. The backend test gate requires at least the observed 150 passing tests, no failures, no errors and no skipped tests. Only record supported outcomes after the actual run.

## Operational acceptance

The private institutional installation and its day-to-day users, software prerequisites, permissions, licensing, security policy, backup retention and recovery procedure require their own acceptance. The public portfolio demo cannot replace that process.
