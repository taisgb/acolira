// Guard for scripts that change global PostgreSQL roles (OP-01).
// A database named acolira_test does not prove the cluster is exclusive:
// roles are cluster-wide, so ALTER ROLE here would also affect any other
// database living in the same cluster. Keep in sync with
// apps/api/test/integration/helpers/database.ts (OP-02).

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);
const TEST_DATABASE = /^\/acolira_test(?:_[a-z0-9]+)?$/;
const DISPOSABLE_DATABASE =
  /^(?:acolira_test(?:_[a-z0-9_]+)?|acolira_restore_[0-9]+)$/;
const CLUSTER_ROLES = new Set(["acolira_migrator", "acolira_app"]);

export function disposableTestUrl(value) {
  if (!value) throw new Error("Dedicated TEST_DATABASE_ADMIN_URL required");
  const url = new URL(value);
  if (!LOOPBACK.has(url.hostname) || !TEST_DATABASE.test(url.pathname))
    throw new Error("Dedicated local acolira_test database required");
  return url;
}

/**
 * Refuses unless the operator declared the cluster disposable AND the cluster
 * holds nothing but Acolira test databases and the two Acolira test roles.
 * Runs read-only catalog queries only; call before any DDL or ALTER ROLE.
 */
export async function assertDisposableCluster(admin, env = process.env) {
  disposableTestUrl(env.TEST_DATABASE_ADMIN_URL);
  if (env.ACOLIRA_DISPOSABLE_POSTGRES !== "1")
    throw new Error(
      "Set ACOLIRA_DISPOSABLE_POSTGRES=1 only for a dedicated, disposable PostgreSQL cluster",
    );
  const databases = (
    await admin.query(
      "SELECT datname FROM pg_database WHERE NOT datistemplate AND datname <> 'postgres'",
    )
  ).rows.filter((row) => !DISPOSABLE_DATABASE.test(row.datname));
  const roles = (
    await admin.query(
      "SELECT rolname FROM pg_roles WHERE rolname NOT LIKE 'pg\\_%' AND rolname <> current_user",
    )
  ).rows.filter((row) => !CLUSTER_ROLES.has(row.rolname));
  if (databases.length || roles.length)
    throw new Error(
      `PostgreSQL cluster is not exclusive to Acolira tests (${databases.length} foreign databases, ${roles.length} foreign roles); refusing to alter global roles`,
    );
  const { assertDisposableContainer } = await import('../../../tools/disposable-postgres.mjs');
  await assertDisposableContainer(admin, env);
}
