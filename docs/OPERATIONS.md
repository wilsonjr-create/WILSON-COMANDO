# Operations and institutional release boundaries

## Public source vs. operational distribution

| Public source edition | Institutional distribution workflow |
| --- | --- |
| Anonymized application source and tests | Verified Windows runtime package |
| Fresh disposable local demo | Desktop launcher and controlled start/stop |
| Generic optional portal settings | Authorized institution-specific configuration |
| No customer accounts or operational records | New commander account and safeguards during provisioning |
| No private installer configuration or backups | Local scheduled backups and recovery procedure |

The public demo is disposable. The installed institutional instance is not. Never use a demonstration command or disposable-container cleanup procedure against an operational database.

## Data integrity

The institutional backup workflow creates PostgreSQL dumps and role definitions without original role passwords, checks integrity using SHA-256, and preserves validated backups. A restoration rehearsal used an isolated PostgreSQL 17 instance and compared data and schema metadata before acceptance.

Backup archives can contain operational data and password hashes. They are not included in this repository. The earlier workflow does not automatically encrypt them or upload them externally; encryption, off-device redundancy, retention and access controls remain deployment decisions.

## Recovery principles

1. Preserve the affected database and validated backups.
2. Identify the most recent verified archive and confirm integrity.
3. Restore to a separate compatible PostgreSQL 17 environment.
4. Recreate authorized credentials and verify schema, data, permissions and application behavior.
5. Plan a controlled return to service only after acceptance; do not overwrite the original as a shortcut.

The historical restoration test does not constitute a guaranteed recovery time or recovery point objective for a future installation.

## Known boundaries

- The assistant can be unavailable; ordinary business features must remain available independently.
- Alerts are shown inside the application, not a guaranteed external notification service.
- Printable meeting records are not digitally signed documents.
- General document storage and multi-user administration are not part of this source baseline.
- External portal links do not provide embedded authentication or data synchronization.
- Remote or shared-network deployment would require a dedicated review of TLS, authorization, session settings and institutional policy.
