// Run against Lovable Cloud only when its private database connection is supplied.
// Every fixture and accounting event is rolled back, including failures.
import { describe, expect, it } from "vitest";
import postgres from "postgres";
// The sandbox's read-only connection cannot execute RPCs; supply a dedicated
// integration-test connection explicitly, never weaken database grants.
const connection = process.env["BOOKS_INTEGRATION_DATABASE_URL"];
const userId = process.env["BOOKS_TEST_USER_ID"];
const suite = connection && userId ? describe : describe.skip;
const rolledBack = new Error("books-test-rollback");
suite("Books transactional accounting", () => {
  async function fixture(run: (sql: postgres.TransactionSql, org: string, entity: string, supplier: string, expense: string, bank: string, cash: string, date: string) => Promise<void>) {
    if (!connection || !userId) throw new Error("A test-user database session is required");
    const db = postgres(connection, { max: 1, prepare: false });
    try {
      await db.begin(async sql => {
        await sql`select set_config('request.jwt.claim.sub',${userId},true),set_config('request.jwt.claims',${JSON.stringify({ sub: userId, role: "authenticated" })},true)`;
        const [orgRow] = await sql`select public.create_organisation('Books rollback verification','Professional services','UGX') id`;
        const org = String(orgRow?.["id"] ?? "");
        // create_organisation makes the entity in the managed foundation.
        const [entityRow] = await sql`select id from public.legal_entities where organisation_id=${org}`;
        const entity = String(entityRow?.["id"] ?? "");
        if (!entity) throw new Error("No legal entity in fixture");
        await sql`select public.initialise_books(${org},${entity})`;
        const accounts = await sql`select id,system_key,code from public.chart_of_accounts where legal_entity_id=${entity}`;
        const find = (code: string) => String(accounts.find(a => a["code"] === code)?.["id"] ?? "");
        const [party] = await sql`select public.create_business_party(${org},${sql.json({ name: "Rollback supplier", kind: "both", email: "", telephone: "", taxId: "", billingAddress: "" })}) id`;
        const [today] = await sql`select current_date::text date`;
        await run(sql, org, entity, String(party?.["id"]), find("6000"), find("1100"), find("1000"), String(today?.["date"]));
        await sql`set constraints all immediate`;
        throw rolledBack;
      });
    } catch (error) { if (error !== rolledBack) throw error; } finally { await db.end(); }
  }
  const payload = (supplier: string, expense: string, date: string, price = 1000) => ({ supplierId: supplier, issueDate: date, dueDate: date, reference: "TEST", notes: "", taxMode: "exclusive", lines: [{ description: "Services", accountId: expense, quantity: 1, unitPrice: price, discountRate: 0, taxRateId: "" }] });
  async function bill(sql: postgres.TransactionSql, org: string, entity: string, supplier: string, expense: string, date: string) {
    const [row] = await sql`select public.create_supplier_bill(${org},${entity},${sql.json(payload(supplier, expense, date))}) id`;
    const id = String(row?.["id"]); await sql`select public.post_supplier_bill(${org},${entity},${id})`; return id;
  }
  it("posts a balanced 1,000 bill exactly once", async () => fixture(async (sql, org, entity, supplier, expense, _bank, _cash, date) => {
    const id = await bill(sql, org, entity, supplier, expense, date); await sql`select public.post_supplier_bill(${org},${entity},${id})`;
    const [row] = await sql`select count(distinct j.id)::int count,sum(l.debit)::text debit,sum(l.credit)::text credit from public.journal_entries j join public.journal_entry_lines l on l.journal_entry_id=j.id where j.source_id=${id}`;
    expect(row?.["count"]).toBe(1); expect(Number(row?.["debit"])).toBe(1000); expect(Number(row?.["credit"])).toBe(1000);
  }));
  it("records partial and full payments, with retry protection", async () => fixture(async (sql, org, entity, supplier, expense, bank, _cash, date) => {
    const id = await bill(sql, org, entity, supplier, expense, date);
    const payment = { amount: 400, paymentDate: date, accountId: bank, reference: "PARTIAL", idempotencyKey: crypto.randomUUID() };
    const [first] = await sql`select public.record_supplier_payment(${org},${entity},${id},${sql.json(payment)}) id`;
    const [retry] = await sql`select public.record_supplier_payment(${org},${entity},${id},${sql.json(payment)}) id`;
    expect(retry?.["id"]).toBe(first?.["id"]);
    const [partial] = await sql`select amount_paid from public.supplier_bills where id=${id}`; expect(Number(partial?.["amount_paid"])).toBe(400);
    await sql`select public.record_supplier_payment(${org},${entity},${id},${sql.json({ ...payment, amount: 600, idempotencyKey: crypto.randomUUID() })})`;
    const [full] = await sql`select amount_paid,total from public.supplier_bills where id=${id}`; expect(Number(full?.["amount_paid"])).toBe(1000);
  }));
  it("rejects overpayments without changing the ledger", async () => fixture(async (sql, org, entity, supplier, expense, bank, _cash, date) => {
    const id = await bill(sql, org, entity, supplier, expense, date);
    await expect(sql.savepoint(async tx => { await tx`select public.record_supplier_payment(${org},${entity},${id},${tx.json({ amount: 1001, paymentDate: date, accountId: bank, reference: "", idempotencyKey: crypto.randomUUID() })})`; })).rejects.toThrow("outstanding");
    const [row] = await sql`select count(*)::int count from public.supplier_payments where bill_id=${id}`; expect(row?.["count"]).toBe(0);
  }));
  it("rejects editing posted bills", async () => fixture(async (sql, org, entity, supplier, expense, _bank, _cash, date) => {
    const id = await bill(sql, org, entity, supplier, expense, date);
    await expect(sql.savepoint(async tx => { await tx`select public.save_supplier_bill(${org},${entity},${id},${tx.json(payload(supplier,expense,date,999))})`; })).rejects.toThrow("draft");
  }));
  it("keeps draft orders out of actuals and converts approved orders once", async () => fixture(async (sql, org, entity, supplier, expense, _bank, _cash, date) => {
    const p = payload(supplier,expense,date); const [order] = await sql`select public.save_purchase_order(${org},${entity},${sql.json(p)}) id`; const oid=String(order?.["id"]);
    const [before] = await sql`select public.get_books_financial_reports(${org},${entity},${date},${date}) report`; expect(before?.["report"].income.netProfit).toBe(0);
    await sql`select public.approve_purchase_order(${org},${entity},${oid})`;
    await sql`select public.create_supplier_bill(${org},${entity},${sql.json({...p,purchaseOrderId:oid})})`;
    await expect(sql.savepoint(async tx => { await tx`select public.create_supplier_bill(${org},${entity},${tx.json({...p,purchaseOrderId:oid})})`; })).rejects.toThrow();
  }));
  it("reconciles profit, balance sheet, cash flow and supplier statements", async () => fixture(async (sql, org, entity, supplier, expense, bank, _cash, date) => {
    const id = await bill(sql,org,entity,supplier,expense,date);
    await sql`select public.record_supplier_payment(${org},${entity},${id},${sql.json({amount:400,paymentDate:date,accountId:bank,reference:"PAY",idempotencyKey:crypto.randomUUID()})})`;
    const [row]=await sql`select public.get_books_financial_reports(${org},${entity},${date},${date}) report`; const report=row?.["report"];
    expect(report.income.netProfit).toBe(-1000); expect(report.balanceSheet.difference).toBe(0); expect(report.cashFlow.operating).toBe(-400); expect(report.cashFlow.closing).toBe(-400); expect(report.payableAgeing[0]?.outstanding).toBe(600);
    const [statement]=await sql`select public.get_books_party_statement(${org},${entity},${supplier},'supplier',${date},${date}) report`; expect(statement?.["report"].closing).toBe(600);
  }));
  it("imports, matches and locks a balanced bank statement", async () => fixture(async (sql,org,entity,_supplier,expense,bank,_cash,date) => {
    const [movement]=await sql`select public.post_bank_transaction(${org},${entity},${sql.json({accountId:bank,counterAccountId:expense,kind:"charge",amount:500,date,reference:"TEST CHARGE",idempotencyKey:crypto.randomUUID()})}) id`;
    const data={accountId:bank,name:"Rollback statement",from:date,to:date,openingBalance:0,closingBalance:-500,rows:[{date,amount:-500,description:"TEST CHARGE",reference:""}]};
    const [statement]=await sql`select public.import_bank_statement(${org},${entity},${sql.json(data)}) id`; const sid=String(statement?.["id"]);
    const [retry]=await sql`select public.import_bank_statement(${org},${entity},${sql.json(data)}) id`; expect(retry?.["id"]).toBe(sid);
    const [line]=await sql`select id from public.bank_statement_lines where statement_id=${sid}`;
    await expect(sql.savepoint(async tx=>{await tx`select public.close_bank_reconciliation(${org},${entity},${sid})`;})).rejects.toThrow("Match every");
    const [journalLine]=await sql`select id from public.journal_entry_lines where journal_entry_id=${String(movement?.["id"])} and account_id=${bank}`;
    await sql`select public.match_bank_statement_line(${org},${entity},${String(line?.["id"])},${String(journalLine?.["id"])})`;
    await sql`select public.close_bank_reconciliation(${org},${entity},${sid})`;
    const [final]=await sql`select status from public.bank_statements where id=${sid}`; expect(final?.["status"]).toBe("reconciled");
    await expect(sql.savepoint(async tx=>{await tx`select public.unmatch_bank_statement_line(${org},${entity},${String(line?.["id"])})`;})).rejects.toThrow("reconciled");
  }));
  it("eliminates internal transfers from cash flow", async () => fixture(async (sql,org,entity,_supplier,_expense,bank,cash,date)=>{
    await sql`select public.post_bank_transaction(${org},${entity},${sql.json({accountId:bank,counterAccountId:cash,kind:"transfer",amount:100,date,reference:"TRANSFER",idempotencyKey:crypto.randomUUID()})})`;
    const [row]=await sql`select public.get_books_financial_reports(${org},${entity},${date},${date}) report`; expect(row?.["report"].cashFlow.netChange).toBe(0);
  }));
  it("rejects cross-entity purchases and unauthorised reads", async () => fixture(async (sql,org,entity,supplier,expense,_bank,_cash,date)=>{
    await expect(sql.savepoint(async tx=>{await tx`select public.create_supplier_bill(${org},${crypto.randomUUID()},${tx.json(payload(supplier,expense,date))})`;})).rejects.toThrow();
    await expect(sql.savepoint(async tx=>{await tx`select set_config('request.jwt.claim.sub',${crypto.randomUUID()},true)`;await tx`select public.get_books_financial_reports(${org},${entity},${date},${date})`;})).rejects.toThrow("permission");
  }));
});
