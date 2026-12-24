// Staff-access rules, run against Lovable Cloud only when a private database connection is
// supplied. Everything is rolled back, including the temporary change of the staff role.
import { describe, expect, it } from "vitest";
import postgres from "postgres";

const connection = process.env["BOOKS_INTEGRATION_DATABASE_URL"];
const staffId = process.env["STAFF_TEST_USER_ID"];
const suite = connection && staffId ? describe : describe.skip;
const rolledBack = new Error("admin-phase5-rollback");
const outsider = "00000000-0000-0000-0000-000000000001";

suite("Operations area access", () => {
  async function fixture(run: (sql: postgres.TransactionSql, as: (user: string, aal: string) => Promise<void>) => Promise<void>) {
    if (!connection || !staffId) throw new Error("A staff test user and database session are required");
    const db = postgres(connection, { max: 1, prepare: false });
    try {
      await db.begin(async (sql) => {
        const as = async (user: string, aal: string) => {
          await sql`select set_config('request.jwt.claim.sub',${user},true),set_config('request.jwt.claims',${JSON.stringify({ sub: user, role: "authenticated", aal })},true)`;
        };
        await run(sql, as);
        throw rolledBack;
      });
    } catch (error) {
      if (error !== rolledBack) throw error;
    } finally {
      await db.end();
    }
  }
  const refused = async (sql: postgres.TransactionSql, query: () => Promise<unknown>) => {
    await sql`savepoint attempt`;
    let failed = false;
    try {
      await query();
    } catch {
      failed = true;
    }
    await sql`rollback to savepoint attempt`;
    return failed;
  };
  it("refuses customers and staff without a second factor", async () => {
    await fixture(async (sql, as) => {
      await as(outsider, "aal2");
      expect(await refused(sql, () => sql`select public.admin_read('overview','{}')`)).toBe(true);
      expect(await refused(sql, () => sql`select public.admin_action('staff.add',${sql.json({ email: "a@b.co", role: "super_admin", reason: "Trying to join" })})`)).toBe(true);
      await as(staffId!, "aal1");
      expect(await refused(sql, () => sql`select public.admin_read('overview','{}')`)).toBe(true);
    });
  });
  it("refuses former staff and limits lower roles", async () => {
    await fixture(async (sql, as) => {
      await as(staffId!, "aal2");
      await sql`update public.staff_members set role='read_only' where user_id=${staffId!}`;
      await sql`select public.admin_read('overview','{}')`;
      for (const view of ["kyc", "apps", "audit", "staff"]) expect(await refused(sql, () => sql`select public.admin_read(${view},'{}')`)).toBe(true);
      await sql`update public.staff_members set status='removed',role='super_admin' where user_id=${staffId!}`;
      for (const view of ["overview", "organisations", "users", "audit", "staff"]) expect(await refused(sql, () => sql`select public.admin_read(${view},'{}')`)).toBe(true);
    });
  });
  it("stops staff changing their own role and anyone editing the audit log", async () => {
    await fixture(async (sql, as) => {
      await as(staffId!, "aal2");
      expect(await refused(sql, () => sql`select public.admin_action('staff.role',${sql.json({ id: staffId, role: "operations", reason: "Changing myself" })})`)).toBe(true);
      expect(await refused(sql, () => sql`update public.staff_audit_log set reason='changed'`)).toBe(true);
      expect(await refused(sql, () => sql`delete from public.staff_audit_log`)).toBe(true);
    });
  });
});
