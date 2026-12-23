import { useQuery } from "@tanstack/react-query";
import { listPurchases } from "@/lib/books-daily.functions";
import { financeWorkspaceSchema } from "@/lib/books-finance";
import { ExportButton, Pager, SearchBox, SelectBox } from "./books-list";
import type { ListNav } from "./books-parties";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Plus,
  ReceiptText,
  ClipboardCheck,
  Users,
  CreditCard,
  ChevronLeft,
  ChevronRight,
  Eye,
  Check,
  FilePlus,
} from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { SupplierBillEditor, type BooksData, type FinanceExecute } from "./supplier-bill-editor";
import { saveCustomer } from "@/lib/books.functions";
import { getSupplierBillDetail } from "@/lib/books-finance.functions";
import { customerSchema, formatMoney } from "@/lib/books";
import { useFormErrors } from "@/hooks/use-form-errors";
import { PostingConfirm } from "./posting-confirm";
import type { BillDetail, FinanceWorkspace, PurchasePayload } from "@/lib/books-finance";
export function PurchasesPanel({
  organisationId,
  legalEntityId,
  currency,
  base,
  finance: initialFinance,
  execute,
  busy,
  offset,
  setOffset,
  refresh,
  view: urlView,
  record,
  onRecord,
  nav,
  setNav,
}: {
  organisationId: string;
  legalEntityId: string;
  currency: string;
  base: BooksData;
  finance: FinanceWorkspace;
  execute: FinanceExecute;
  busy: boolean;
  offset: number;
  setOffset: (v: number) => void;
  refresh: () => Promise<unknown>;
  view: string;
  record: string;
  onRecord: (record: string) => void;
  nav: ListNav;
  setNav: (changes: Partial<ListNav>) => void;
}) {
  // The page (bills, orders, payments made) comes from the Books address.
  const view = ["bills", "orders", "vouchers"].includes(urlView) ? urlView : "bills";
  const fetchList = useServerFn(listPurchases);
  const kind = view === "orders" ? "orders" : view === "vouchers" ? "vouchers" : "bills";
  const query = { organisationId, legalEntityId, kind, search:nav.q, status:nav.filter || "all", sort:nav.sort || "date", page:nav.page,pageSize:25 } as const;
  const list=useQuery({queryKey:["organisation",organisationId,"books",legalEntityId,"purchases",query],queryFn:()=>fetchList({data:query})});
  const field=kind === "vouchers" ? "payments" : kind;
  const finance=financeWorkspaceSchema.parse({...initialFinance,[field]:list.data?.rows ?? [],billCount:list.data?.total ?? 0});
  const [editor, setEditor] = useState<{
    detail: BillDetail | null;
    orderPayload?: PurchasePayload;
    orderId?: string;
    isOrder?: boolean;
  } | null>(null);
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [supplier, setSupplier] = useState({
    name: "",
    email: "",
    telephone: "",
    taxId: "",
    billingAddress: "",
  });
  const [error, setError] = useState("");
  const fe = useFormErrors();
  const [approving, setApproving] = useState<FinanceWorkspace["orders"][number] | null>(null);
  const [loading, setLoading] = useState(false);
  const fetchDetail = useServerFn(getSupplierBillDetail);
  const addSupplier = useServerFn(saveCustomer);
    async function openBill(id: string) {
    setLoading(true);
    setError("");
    try {
      const detail = await fetchDetail({ data: { organisationId, legalEntityId, id } });
      setEditor({ detail });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to open bill");
    } finally {
      setLoading(false);
    }
  }
  // The open bill is part of the Books address, so refresh, Back and shared links reopen it.
  useEffect(() => {
    if (!record) setEditor(null);
    else if (record === "new") setEditor({ detail: null, isOrder: view === "orders" });
    else void openBill(record);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record]);
  async function saveSupplier(event: React.FormEvent) {
    event.preventDefault();
    const valid = fe.check(customerSchema, { organisationId, ...supplier, kind: "supplier" });
    if (!valid) return;
    setLoading(true);
    try {
      await addSupplier({ data: valid });
      await refresh();
      setSupplierOpen(false);
      setSupplier({ name: "", email: "", telephone: "", taxId: "", billingAddress: "" });
    } catch (cause) {
      fe.fail(cause, "Unable to save supplier");
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <div className="finance-toolbar">
        <span />
        {base.canManage && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setSupplierOpen(true)}>
              <Users />
              Add supplier
            </Button>
            <Button onClick={() => onRecord("new")}>
              <Plus />
              {view === "orders" ? "New order" : "New bill"}
            </Button>
          </div>
        )}
      </div>
      <div className="list-toolbar">
        <SearchBox label="Search purchases" value={nav.q} onChange={(q)=>setNav({q,page:0})}/>
        <SelectBox label="Show" value={nav.filter || "all"} options={kind === "orders" ? [["all","All orders"],["draft","Draft"],["approved","Approved"],["billed","Billed"]] : kind === "bills" ? [["all","All bills"],["draft","Draft"],["unpaid","Unpaid"],["partly_paid","Partly paid"],["paid","Paid"]] : [["all","All payments"]]} onChange={(filter)=>setNav({filter:filter === "all" ? "" :filter,page:0})}/>
        <SelectBox label="Sort by" value={nav.sort || "date"} options={[["date","Newest first"],["supplier","Supplier A–Z"],["total","Highest amount"]]} onChange={(sort)=>setNav({sort:sort === "date" ? "" :sort,page:0})}/>
        <ExportButton filename={`${kind}.csv`} load={async()=>{
          const all:Record<string,string|number>[]=[];
          for(let page=0;;page++){
            const batch=await fetchList({data:{...query,page,pageSize:500}});
            all.push(...batch.rows.map(r=>({Reference:String(r["bill_number"] ?? r["order_number"] ?? r["voucher_number"] ?? ""),Supplier:String(r["supplier_name"] ?? ""),Date:String(r["issue_date"] ?? r["order_date"] ?? r["payment_date"] ?? ""),Amount:Number(r["total"] ?? r["amount"] ?? 0),Status:String(r["status"] ?? "paid")})));
            if(all.length>=batch.total||!batch.rows.length)break;
          }
          return all;
        }}/>
      </div>
      {list.isPending && <p role="status">Loading purchases…</p>}
      {list.isError && <div><p role="alert">{list.error.message}</p><Button variant="outline" onClick={()=>list.refetch()}>Try again</Button></div>}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {view === "bills" && (
        <>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Bill</th>
                  <th>Supplier</th>
                  <th>Due</th>
                  <th>Status</th>
                  <th>Total</th>
                  <th>Outstanding</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {finance.bills.map((b) => (
                  <tr key={b.id}>
                    <td>
                      {b.bill_number}
                      <small className="table-secondary">{b.supplier_reference}</small>
                    </td>
                    <td>{String(list.data?.rows.find(row=>row["id"]===b.id)?.["supplier_name"] ?? base.customers.find((p) => p.id === b.supplier_id)?.name ?? "Supplier")}</td>
                    <td>{b.due_date}</td>
                    <td>
                      <span className="neutral-tag">
                        {b.status === "draft"
                          ? "Draft"
                          : b.amount_paid >= b.total
                            ? "Paid"
                            : b.amount_paid > 0
                              ? "Partially paid"
                              : "Posted"}
                      </span>
                    </td>
                    <td>{formatMoney(b.total, currency)}</td>
                    <td>
                      {b.status === "posted" ? formatMoney(b.total - b.amount_paid, currency) : "—"}
                    </td>
                    <td>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Open bill"
                        aria-label={`Open ${b.bill_number}`}
                        disabled={loading}
                        onClick={() => onRecord(b.id)}
                      >
                        <Eye />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!finance.bills.length && (
              <div className="empty-state">
                <ReceiptText />
                <h3>No supplier bills</h3>
              </div>
            )}
          </div>
        </>
      )}
      {view === "orders" && (
        <>
          <p className="text-xs text-muted-foreground mb-3">
            Purchase orders are commitments, not costs until they become bills.
          </p>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Supplier</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th>Total</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {finance.orders.map((o) => (
                  <tr key={o.id}>
                    <td>
                      {o.order_number}
                      <small className="table-secondary">
                        {o.payload.lines.map((l) => l.description).join(" · ")}
                      </small>
                    </td>
                    <td>{base.customers.find((p) => p.id === o.supplier_id)?.name}</td>
                    <td>{o.order_date}</td>
                    <td>{o.status}</td>
                    <td>{formatMoney(o.total, currency)}</td>
                    <td>
                      <div className="flex gap-2">
                        {o.status === "draft" && base.canPost && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => setApproving(o)}
                          >
                            <Check />
                            Approve
                          </Button>
                        )}
                        {o.status === "approved" && base.canManage && (
                          <Button
                            size="sm"
                            onClick={() =>
                              setEditor({ detail: null, orderPayload: o.payload, orderId: o.id })
                            }
                          >
                            <FilePlus />
                            Create bill
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!finance.orders.length && (
              <div className="empty-state">
                <ClipboardCheck />
                <h3>No purchase orders</h3>
              </div>
            )}
          </div>
        </>
      )}
      {view === "vouchers" && (
        <>
          <p className="text-xs text-muted-foreground mb-3">Payments made to suppliers</p>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Voucher</th>
                  <th>Supplier</th>
                  <th>Date</th>
                  <th>Pay from</th>
                  <th>Reference</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {finance.payments.map((p) => (
                  <tr key={p.id}>
                    <td>{p.voucher_number}</td>
                    <td>{base.customers.find((s) => s.id === p.supplier_id)?.name}</td>
                    <td>{p.payment_date}</td>
                    <td>{base.accounts.find((a) => a.id === p.account_id)?.name}</td>
                    <td>{p.reference || "—"}</td>
                    <td>{formatMoney(p.amount, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!finance.payments.length && (
              <div className="empty-state">
                <CreditCard />
                <h3>No supplier payments</h3>
              </div>
            )}
          </div>
        </>
      )}
      <Pager page={nav.page} pageSize={25} total={list.data?.total ?? 0} onPage={(page)=>setNav({page})}/>
      {editor && (
        <SupplierBillEditor
          {...editor}
          organisationId={organisationId}
          legalEntityId={legalEntityId}
          currency={currency}
          data={base}
          execute={execute}
          busy={busy}
          onSupplierAdded={refresh}
          onClose={() => {
            setEditor(null);
            if (record) onRecord("");
          }}
        />
      )}
      <PostingConfirm
        open={approving !== null}
        title="Approve this purchase order?"
        description="An approved order can be turned into a supplier bill. Approval cannot be withdrawn."
        rows={
          approving
            ? [
                { label: "Order date", value: approving.order_date },
                {
                  label: "Supplier",
                  value: base.customers.find((p) => p.id === approving.supplier_id)?.name ?? "—",
                },
                { label: "Total", value: formatMoney(approving.total, currency) },
              ]
            : []
        }
        confirmLabel="Approve order"
        busy={busy}
        onConfirm={() => {
          if (!approving) return;
          void execute({ organisationId, legalEntityId, action: "approveOrder", id: approving.id })
            .catch(() => {})
            .finally(() => setApproving(null));
        }}
        onCancel={() => setApproving(null)}
      />
      <Dialog
        open={supplierOpen}
        onOpenChange={(value) => {
          fe.clear();
          setSupplierOpen(value);
        }}
      >
        <DialogContent>
          <DialogTitle>Add supplier</DialogTitle>
          <DialogDescription>Shared business directory</DialogDescription>
          <form onSubmit={saveSupplier} className="space-y-4" noValidate>
            {[
              { key: "name", label: "Supplier name" },
              { key: "email", label: "Email" },
              { key: "telephone", label: "Telephone" },
              { key: "taxId", label: "Tax ID" },
              { key: "billingAddress", label: "Billing address" },
            ].map((field) => (
              <label className="block text-sm" key={field.key}>
                {field.label}
                <Input
                  aria-label={field.label}
                  {...fe.field(field.key)}
                  value={supplier[field.key as keyof typeof supplier]}
                  type={field.key === "email" ? "email" : "text"}
                  required={field.key === "name"}
                  onChange={(e) => setSupplier((v) => ({ ...v, [field.key]: e.target.value }))}
                />
                {fe.error(field.key)}
              </label>
            ))}
            {fe.summary}
            <Button disabled={loading} type="submit">
              <Plus />
              Save supplier
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
