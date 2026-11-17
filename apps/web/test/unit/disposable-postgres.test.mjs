import { describe, expect, it, vi } from "vitest";
// Container identity has independent behavioural tests, including mismatched servers.
vi.mock('../../../../tools/disposable-postgres.mjs',()=>({assertDisposableContainer:vi.fn()}));
import { assertDisposableCluster } from "../../scripts/disposable-postgres.mjs";

// No connection is opened: a fake admin records every SQL statement so the
// suite proves that nothing besides read-only catalog queries runs on refusal.
const url = "postgresql://postgres@127.0.0.1:5432/acolira_test";
const env = { TEST_DATABASE_ADMIN_URL: url, ACOLIRA_DISPOSABLE_POSTGRES: "1" };
function fakeAdmin({ databases = ["acolira_test"], roles = [] } = {}) {
  const queries = [];
  return {
    queries,
    async query(sql) {
      queries.push(sql);
      if (sql.includes("pg_database"))
        return { rows: databases.map((datname) => ({ datname })) };
      if (sql.includes("pg_roles"))
        return { rows: roles.map((rolname) => ({ rolname })) };
      throw new Error("unexpected statement");
    },
  };
}
const onlyCatalogReads = (admin) =>
  admin.queries.every((sql) => /^SELECT (datname|rolname) FROM pg_/.test(sql));

describe("disposable PostgreSQL guard (OP-01)", () => {
  it("accepts a cluster holding only Acolira test databases and roles", async () => {
    const admin = fakeAdmin({
      databases: ["acolira_test", "acolira_test_web_0123456789ab", "acolira_restore_1731"],
      roles: ["acolira_migrator", "acolira_app"],
    });
    await expect(assertDisposableCluster(admin, env)).resolves.toBeUndefined();
    expect(onlyCatalogReads(admin)).toBe(true);
  });

  it.each([
    ["a development database", { databases: ["acolira_test", "acolira"] }],
    ["another application's database", { databases: ["acolira_test", "billing"] }],
    ["another application's role", { roles: ["acolira_app", "billing_app"] }],
  ])("refuses a shared cluster with %s before any change", async (_, inventory) => {
    const admin = fakeAdmin(inventory);
    await expect(assertDisposableCluster(admin, env)).rejects.toThrow(/not exclusive/);
    expect(onlyCatalogReads(admin)).toBe(true);
  });

  it.each([
    ["without the disposable declaration", { TEST_DATABASE_ADMIN_URL: url }, /ACOLIRA_DISPOSABLE_POSTGRES/],
    ["for a remote host", { ...env, TEST_DATABASE_ADMIN_URL: "postgresql://postgres@db.example/acolira_test" }, /local acolira_test/],
    ["for a non-test database", { ...env, TEST_DATABASE_ADMIN_URL: "postgresql://postgres@localhost/acolira" }, /local acolira_test/],
    ["without URL", { ACOLIRA_DISPOSABLE_POSTGRES: "1" }, /required/],
  ])("refuses %s without querying the cluster", async (_, badEnv, message) => {
    const admin = fakeAdmin();
    await expect(assertDisposableCluster(admin, badEnv)).rejects.toThrow(message);
    expect(admin.queries).toEqual([]);
  });
});
