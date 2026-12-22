// Phase 1 accounting rules, run against Lovable Cloud only when a private database
// connection is supplied. Every fixture is rolled back, including on failure.
import { describe, expect, it } from "vitest";
import postgres from "postgres";

const connection = process.env["BOOKS_INTEGRATION_DATABASE_URL"];
const userId = process.env["BOOKS_TEST_USER_ID"];
const suite = connection && userId ? describe : describe.skip;
const rolledBack = new Error("books-phase1-rollback");

suite("Books Phase 1 rules", () => {
  async function fixture(
    run: (sql: postgres.TransactionSql, org: string, entity: string) => Promise<void>,
  ) {
    if (!connection || !userId) throw new Error("A test-user database session is required");
    const db = postgres(connection, { max: 1, prepare: false });
    try {
      await db.begin(async (sql) => {
        await sql`select set_config('request.jwt.claim.sub',${userId},true),set_config('request.jwt.claims',${JSON.stringify({ sub: userId, role: "authenticated" })},true)`;
        const [orgRow] =
          await sql`select public.create_organisation('Phase 1 rollback verification','Consulting','UGX') id`;
        const org = String(orgRow?.["id"] ?? "");
        const [entityRow] =
          await sql`select id from public.legal_entities where organisation_id=${org}`;
        await run(sql, org, String(entityRow?.["id"] ?? ""));
        await sql`set constraints all immediate`;
        throw rolledBack;
      });
    } catch (error) {
      if (error !== rolledBack) throw error;
    } finally {
      await db.end();
    }
  }
  const invoice = (customer: string, revenue: string, date: string, key?: string) => ({
    customerId: customer,
    issueDate: date,
    dueDate: date,
    customerReference: "",
    notes: "",
    taxMode: "exclusive",
    ...(key ? { idempotencyKey: key } : {}),
    lines: [
      {
        description: "Work",
        revenueAccountId: revenue,
        quantity: 1,
        unitPrice: 1000,
        discountRate: 0,
        taxRateId: "",
      },
    ],
  });
  async function customerAndRevenue(sql: postgres.TransactionSql, org: string, entity: string) {
    const [party] =
      await sql`select public.create_business_party(${org},${sql.json({ name: "Rollback customer", kind: "customer", email: "", telephone: "", taxId: "", billingAddress: "" })}) id`;
    const [revenue] =
      await sql`select id from public.chart_of_accounts where legal_entity_id=${entity} and system_key='sales_revenue'`;
    return { customer: String(party?.["id"]), revenue: String(revenue?.["id"]) };
  }

  it("respects the financial year start month and opens the next year once, without overlap", async () =>
    fixture(async (sql, org, entity) => {
      await sql`select public.initialise_books_for_year(${org},${entity},7)`;
      const first =
        await sql`select starts_on::text s,ends_on::text e from public.financial_years where legal_entity_id=${entity}`;
      expect(first).toHaveLength(1);
      expect(first[0]?.["s"]?.slice(5)).toBe("07-01");
      expect(first[0]?.["e"]?.slice(5)).toBe("06-30");
      await sql`select public.open_next_financial_year(${org},${entity})`;
      const [counts] =
        await sql`select (select count(*)::int from public.financial_years where legal_entity_id=${entity}) years,(select count(*)::int from public.accounting_periods where legal_entity_id=${entity}) periods,(select count(distinct starts_on)::int from public.accounting_periods where legal_entity_id=${entity}) starts`;
      expect(counts).toMatchObject({ years: 2, periods: 24, starts: 24 });
      await expect(
        sql.savepoint((tx) => tx`select public.open_next_financial_year(${org},${entity})`),
      ).rejects.toThrow("already open");
      await expect(
        sql.savepoint(
          (tx) =>
            tx`insert into public.financial_years(organisation_id,legal_entity_id,name,starts_on,ends_on) select ${org},${entity},'Overlap',starts_on+30,ends_on+30 from public.financial_years where legal_entity_id=${entity} limit 1`,
        ),
      ).rejects.toThrow("cannot overlap");
    }));

  it("keeps a year open at least 60 days ahead and rejects dates beyond open periods", async () =>
    fixture(async (sql, org, entity) => {
      await sql`select public.initialise_books(${org},${entity})`;
      const [ahead] =
        await sql`select (max(ends_on)-public.books_today(${org}))::int days from public.financial_years where legal_entity_id=${entity}`;
      expect(Number(ahead?.["days"])).toBeGreaterThan(60);
      const [again] = await sql`select public.ensure_books_financial_years(${org},${entity}) n`;
      expect(again?.["n"]).toBe(0);
      const { customer, revenue } = await customerAndRevenue(sql, org, entity);
      const [far] =
        await sql`select public.create_invoice(${org},${entity},${sql.json(invoice(customer, revenue, "2099-01-05"))}) id`;
      await expect(
        sql.savepoint(
          (tx) => tx`select public.post_invoice(${org},${entity},${String(far?.["id"])})`,
        ),
      ).rejects.toThrow("outside an open accounting period");
    }));

  it("creates one draft per save key and never duplicates after posting", async () =>
    fixture(async (sql, org, entity) => {
      await sql`select public.initialise_books(${org},${entity})`;
      const { customer, revenue } = await customerAndRevenue(sql, org, entity);
      const [day] = await sql`select public.books_today(${org})::text d`;
      const payload = invoice(customer, revenue, String(day?.["d"]), crypto.randomUUID());
      const [a] = await sql`select public.create_invoice(${org},${entity},${sql.json(payload)}) id`;
      const [b] =
        await sql`select public.create_invoice(${org},${entity},${sql.json({ ...payload, notes: "retry" })}) id`;
      expect(b?.["id"]).toBe(a?.["id"]);
      await sql`select public.post_invoice(${org},${entity},${String(a?.["id"])})`;
      const [c] = await sql`select public.create_invoice(${org},${entity},${sql.json(payload)}) id`;
      expect(c?.["id"]).toBe(a?.["id"]);
      const [count] =
        await sql`select count(*)::int n from public.invoices where legal_entity_id=${entity}`;
      expect(count?.["n"]).toBe(1);
    }));

  it("reports cash, receivables and payables as balances and counts added bank accounts as cash", async () =>
    fixture(async (sql, org, entity) => {
      await sql`select public.initialise_books(${org},${entity})`;
      const { customer, revenue } = await customerAndRevenue(sql, org, entity);
      const [day] = await sql`select public.books_today(${org})::text d`;
      const today = String(day?.["d"]);
      const [bank] =
        await sql`select public.create_books_bank_account(${org},${entity},'1150','Second bank') id`;
      const [inv] =
        await sql`select public.create_invoice(${org},${entity},${sql.json(invoice(customer, revenue, today))}) id`;
      await sql`select public.post_invoice(${org},${entity},${String(inv?.["id"])})`;
      await sql`select public.record_customer_receipt(${org},${entity},${String(inv?.["id"])},${sql.json({ amount: 400, paymentDate: today, depositAccountId: String(bank?.["id"]), reference: "", idempotencyKey: crypto.randomUUID() })})`;
      // A later period has no movements, yet the balances carry forward.
      const [later] =
        await sql`select public.get_books_report(${org},${entity},(${today}::date+1),(${today}::date+30))->'metrics' m`;
      expect(later?.["m"]).toMatchObject({ revenue: 0, cash: 400, receivables: 600 });
      const [now] =
        await sql`select public.get_books_report(${org},${entity},${today}::date,${today}::date)->'metrics' m`;
      expect(now?.["m"]).toMatchObject({ revenue: 1000, cash: 400, receivables: 600 });
    }));

  it("lets a member add only released applications to their own dashboard", async () =>
    fixture(async (sql, org) => {
      await sql`select public.add_dashboard_app(${org},'books')`;
      await sql`select public.add_dashboard_app(${org},'books')`;
      const [added] =
        await sql`select count(*)::int n from public.user_dashboard_apps where organisation_id=${org}`;
      expect(added?.["n"]).toBe(1);
      await expect(
        sql.savepoint((tx) => tx`select public.add_dashboard_app(${org},'crm')`),
      ).rejects.toThrow("coming soon");
      await sql`select public.remove_dashboard_app(${org},'books')`;
      const [removed] =
        await sql`select count(*)::int n from public.user_dashboard_apps where organisation_id=${org}`;
      expect(removed?.["n"]).toBe(0);
    }));

  it("gives signed-out callers no executable organisation or accounting function", async () =>
    fixture(async (sql) => {
      const [row] =
        await sql`select count(*)::int n from pg_proc p where p.pronamespace='public'::regnamespace and has_function_privilege('anon',p.oid,'EXECUTE')`;
      expect(row?.["n"]).toBe(0);
    }));
});
