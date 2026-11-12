# Migration serialization audit — 2026-11-12

Source: commit `850e21eb0ba05887cf1923d04770623fbc5b7848`, PostgreSQL 17.5.
Only migration history and database catalogs were queried; no clinical rows were inspected.

`acolira` had 61 applied migrations, an exact filename prefix of the 72 local up files:
48 recorded LF hashes, six uniform CRLF hashes and seven mixed LF/CRLF hashes.
`acolira_validacao` had 71 applied migrations, all matching uniform CRLF hashes.

The seven mixed files are pinned in
`apps/api/src/infrastructure/database/legacy-migration-checksums.json` by filename,
canonical SHA-256, recorded SHA-256 and one-based CRLF line numbers. All other
line endings were LF. Reconstructing those bytes from the HEAD Git blobs produced
the exact recorded hashes in all seven cases; normalizing them returned the exact
Git contents. No SQL content changes were needed to explain any checksum.
The unit tests repeat this reconstruction independently against repository SQLs.

The previous migrator hashed UTF-8 text without normalizing line endings. Git
`core.autocrlf=true`, with no SQL attributes, could change those bytes across
checkouts. Whole-file LF/CRLF conversion could not reproduce mixed hashes.
Current SQLs were valid UTF-8 without BOM or mixed endings.

The compatibility reader accepts reproducible uniform LF/CRLF hashes and only the
seven explicitly audited mixed mappings. Both canonical content and recorded hash
must match a mixed mapping. Unknown mixed hashes, renamed/missing files and SQL
changes still fail closed. No recorded checksum is updated. New migrations execute
and hash the same canonical LF SQL. BOM, invalid UTF-8 and lone CR are rejected.
The migration advisory lock, transaction, role gate and batch guards are retained.
SQL checkout attributes fix LF without rewriting historical migration contents.
The diagnostic command uses the same compatibility reader: `pnpm --filter @acolira/api db:diagnose`.

Before correction, all 195 function bodies matched versioned applied definitions
after LF normalization; all 66 inspected tables had forced RLS and the migration
owner. `assertDatabaseSecurityInvariants()` passed. `assertDatabaseSecurity()`
failed because the current application requires pending functions (including 0068
exports), independently of migration checksum validation. This catalog inspection
does not claim a complete replay-based schema comparison.

Pre-correction backup (kept outside Git): 1,645,060 bytes, SHA-256
`4391a0480a5a05aca9b73467204967fa57b485faf555902f76c3bb9f04b3b9d9`.
The TOC, schema extraction and full archive decoding by PostgreSQL 17 `pg_restore`
completed successfully. Full output was discarded to the Windows null device;
no backup content was logged and no database was restored. The hash was unchanged
before and after verification. This verifies archive readability, not a trial
restore or completeness of rows in the original backup.

The database correction was explicitly authorized after the read-only diagnosis.
Existing checksums must remain byte-for-byte unchanged.
Do not run the integration database helper against either existing database: it
rotates cluster-wide role passwords and performs destructive fixture cleanup.

## Authorized correction results

Work was isolated on `codex/migration-history-integrity`; no historical SQL file
was rewritten. The migration reader, diagnostic and controlled push preflight now
share checksum compatibility. Database validation does not require a merge.

`acolira_validacao` advanced from 71 to 72 migrations (0072 only), then `acolira`
advanced from 61 to 72 (the exact eleven approved pending files). Both migration
transactions committed. Every original name, checksum and `applied_at` remained
unchanged; newly inserted checksums are canonical LF. Both security assertions
passed against both databases using the runtime role in read-only sessions.
Reexecuting `pnpm --filter @acolira/api db:migrate` succeeded, and `db:diagnose`
reported 72 applied files and no pending migrations.

Post-correction catalog comparison found identical 530 columns, 421 constraints,
155 indexes, 118 policies, 218 functions (normalizing LF) and 41 user triggers.
Schema/table ACLs differ exclusively by development's existing `acolira_backup`
grants: SELECT on 66 tables and USAGE on four schemas. Implicit owner ACLs were
accounted for. No permissions were changed to make the databases match.

The actual server started with current configuration on a temporary local port.
Both `/api/v1/health/live` and `/api/v1/health/ready` returned HTTP 200. It shut down
normally before the first worker polling interval; no clinical route was invoked.
The existing configuration and security checks were not bypassed.

Validation: all 453 API unit tests (64 files), TypeScript build/typecheck, and lint
of changed code passed. This includes seven exact legacy reconstructions, rejection
of altered/missing/renamed migrations, invalid encodings, role enforcement, batch
guards and rollback behavior. The existing destructive integration suite was not
run against the shared local cluster. Real PostgreSQL validation consisted of the
controlled migrations, history preservation, both security assertions, catalog
comparison and the API smoke test.

The local machine-readable execution report is retained outside version control
at `docs/migration-history-verification.json`. It is an environment-specific
execution record, not a portable test fixture or a required repository artifact.

## Compatibility limits and operational risks

Only line-ending serialization is canonicalized. Whitespace, comments, SQL tokens
and Unicode content are not otherwise rewritten. CRLF inside SQL literals also
becomes LF for newly executed migrations, so authors must use explicit escapes
when literal carriage returns are required. Applied SQL is never reexecuted to
reconcile checksums. Unknown mixed histories remain blocked until separately
audited; do not add a recorded hash without checking the matching canonical SQL.

Invalid UTF-8, BOM and lone CR now fail before migration SQL executes. All SQLs
in this audited source passed these checks. Older migrator binaries still hash
platform-dependent bytes and can reject canonical checksums on CRLF checkouts;
deploy the compatible migrator before applying future migrations.

During the final PR review, database checks are read-only. The existing destructive
integration suite must run only in a dedicated isolated PostgreSQL cluster; its
helper changes cluster-wide roles even when its database name is isolated.

Final PR validation repeated the 38 directly related unit tests (seven files),
TypeScript build/typecheck and lint of changed code. Read-only rechecks confirmed
72 applied migrations, no pending files, unchanged original history and both
security assertions passing in each database. All 144 historical SQL files match
the source commit after line-ending normalization and are excluded from the commit.
The ten intended source/configuration/documentation files were manually reviewed
and scanned for credential patterns and known local secret values; no findings.
