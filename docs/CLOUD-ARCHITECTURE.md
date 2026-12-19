# Cloud architecture and operations

## Edition boundary

The local edition on the default branch uses Java 25, Spring Boot 4, PostgreSQL and optional Ollama. The cloud edition runs the responsive Next.js/TypeScript application and its own server-side Route Handlers on Vercel; Supabase provides Auth and PostgreSQL. No Java process, extra server or local AI installation is needed for the cloud runtime. Both retain the business workflow but the implementations and validation scopes differ. The production deployment is a private workspace protected by authentication, not a public demonstration.

## Request lifecycle

1. The browser requests a same-origin API route.
2. On login, the server verifies the password against Supabase Auth, checks the matching active COMANDANTE profile, revokes the temporary provider session and creates a separate opaque session.
3. Only the token hash is persisted; sessions expire after 30 minutes. Secure cookies are used over HTTPS. Mutations require same-origin and session/CSRF verification. Login attempts are bounded in PostgreSQL.
4. Business handlers validate fields and state transitions, run database transactions as the restricted application role, and let database constraints and audit functions enforce integrity.
5. The command interpreter returns event/personnel proposals. It neither calls a remote AI provider nor persists data. The normal human-reviewed form performs any authorized write.

## Persistence and security

The private `wc` schema is not exposed through the public Data API. Runtime queries use a separate non-superuser, non-BYPASSRLS role via the transaction pooler with validated TLS. Database privileges and row-level security policies restrict access; application authorization is also essential. Audit tables are protected from direct runtime insert/update/delete; audit records are written through controlled database functions/triggers. Documents are held in PostgreSQL with a 3 MiB per-file and 64 MiB aggregate application quota, up to 200 files. File signature/format checks are not malware scanning: only trusted documents should be uploaded.

Production headers include clickjacking protection, no-referrer, nosniff, noindex and a limited Content Security Policy. Noindex is not access control. The real installation remains behind authentication and is not linked from this repository. The original public screenshot evidence uses an isolated empty demo.

## Configure a separate fresh Supabase project

Do not run these migrations on an existing production database or on the local Java edition. They create a new role, schema and tables and are not idempotent. Review all SQL, use a clean independent project, and run in this order as its database administrator:

1. `cloud-db/001-schema.sql`
2. `cloud-db/002-hardening.sql`
3. `cloud-db/003-auth-sessions.sql`
4. `cloud-db/004-documents.sql`

Create and confirm a single test user under Authentication > Users and disable public sign-ups. As administrator, bind that specific confirmed Auth user to one active `COMANDANTE` profile in `wc.usuarios` (matching its UUID and lowercased email). Use fictional data in non-production. Review the SQL columns and constraints before provisioning; no user is automatically created.

The schema initializes `wc_cloud_app` as NOLOGIN. Assign a unique high-entropy password using a trusted administrative PostgreSQL session (for example psql's interactive password command), then enable LOGIN on that role. Keep NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION, NOBYPASSRLS and NOINHERIT. Do not assign admin/service-role credentials to the application. Verify permissions and the active profile before connecting. Do not store administrative credentials in the application or commit passwords, private keys, dotenv files or SQL containing real identities.

## Environment contract

Set variables privately in `frontend/.env.local` for a separate local test project or in the selected Vercel Production environment. The example contains placeholders only.

| Name | Purpose |
|---|---|
| `WC_SUPABASE_URL` | HTTPS project URL for your separate Supabase project |
| `WC_SUPABASE_PUBLISHABLE_KEY` | Publishable key for Auth verification |
| `WC_APP_ORIGIN` | Exact browser origin: HTTPS production domain or local loopback, no path |
| `WC_DATABASE_URL` | Restricted role transaction-pooler URL, port 6543, database postgres; percent-encode its password |
| `WC_DB_CA_PEM` | Trusted CA PEM, if needed; TLS verification is mandatory |
| `NEXT_PUBLIC_WC_ADMIN_PORTAL_URL` | Optional public HTTPS administrative destination, blank by default |
| `NEXT_PUBLIC_WC_EDUCATION_PORTAL_URL` | Optional public HTTPS educational destination, blank by default |

Node.js 24 is recommended. The application permits the Supabase transaction pooler username `wc_cloud_app.<your-project-ref>`, not the postgres admin user. Never suppress certificate validation. Configure optional destinations without secrets, query strings or fragments. The public reference deliberately removes operational portal names and the production-specific approved URL exception.

For an independent local connection, after setting a matching local origin, use `npm ci` and `npm run dev -- --hostname localhost --port 13011` inside frontend. For a separate Vercel project, set root directory to frontend, choose Node.js 24, set only relevant environment variables and check plan eligibility/quotas before deploying. The included Vercel configuration selects São Paulo. **Do not connect this public branch to the existing personal production project or promote its builds there.** Preview environments must not share production credentials. HTTPS, session denial, origin rejection, sign-in/logout and restricted permissions must be verified before accepting any new deployment.

## Validation and operating limitations

- The release evidence comprises 26 simulated auth checks, 21 assistant checks and 16 isolated integration groups, plus a production build and owner acceptance. The PGlite integration suites exercise isolated SQL fixtures rather than the live provider.
- The original production workspace was checked over HTTPS and unauthenticated API requests were denied. At the release checkpoint the database had no business records; its one authorized commander account and access audit remain private.
- Free-tier hosting and database quotas, availability, security feature restrictions and terms may change. No external model inference or paid-model key is required by the deterministic assistant. No claim of perpetual zero cost or availability is made.
- The application is single-commander oriented, not a multi-tenant institutional system. No school records or sensitive personal data should be uploaded without appropriate authorization. Keep credentials unique, rotate them if compromised, and plan authorized encrypted backups and restore rehearsals before storing important records.
- Public source checks and deployment checks are not a third-party penetration test, security audit or compliance certification.
