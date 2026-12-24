import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Eye, LoaderCircle, Plus, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { readAdmin, runAdmin, viewCustomerBooks } from "@/lib/admin.functions";
import { staffStatusOptions } from "@/lib/admin.queries";
import {
  accessRequestSchema, announcementSchema, appAccessSchema, describeChange, flagSchema, kycDecisionSchema, kycLabels, planSchema, reasonSchema, releaseLabels, releaseSchema, staffAddSchema, staffCan, staffRoleLabels, staffRoleNotes, staffRoleSchema, staffRoles,
  ticketReplySchema, ticketStatusLabels, visibleTabs, type AdminAction, type AdminSearch, type AdminView, type StaffStatus,
} from "@/lib/admin";
import { num, rowsOf, text, type Row } from "@/lib/books-advanced";
import { formatMoney } from "@/lib/books";
import { applications } from "@/lib/applications";
import { useFormErrors } from "@/hooks/use-form-errors";
import { Brand } from "./brand";
import { SearchBox } from "./books-list";
import { ActionDialog, DataList, ReasonDialog, statusTag } from "./books-kit";

type Nav = (changes: AdminSearch, replace?: boolean) => void;
const day = (value: string) => (value ? value.slice(0, 10) : "—");
const when = (value: string) => (value ? new Date(value).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "—");
const appName = (key: string) => applications.find((app) => app.key === key)?.name ?? key;

function useAdminView(view: AdminView, params: Record<string, string | number> = {}, enabled = true) {
  const read = useServerFn(readAdmin);
  return useQuery({ queryKey: ["admin", view, params], queryFn: () => read({ data: { view, params } }), staleTime: 5_000, enabled, retry: false });
}
function useAdminAction() {
  const run = useServerFn(runAdmin);
  const client = useQueryClient();
  return async (action: AdminAction, payload: Record<string, unknown>) => {
    await run({ data: { action, payload } });
    await client.invalidateQueries({ queryKey: ["admin"] });
  };
}

/** The Vermaak operations area. Customers never reach this component; the route answers "not found". */
export function AdminArea({ search, onSearch }: { search: AdminSearch; onSearch: Nav }) {
  const status = useQuery(staffStatusOptions);
  if (!status.data)
    return (
      <div className="admin">
        <div className="empty-state" role="status">
          <LoaderCircle className="animate-spin" />
          <p>Loading…</p>
        </div>
      </div>
    );
  if (!status.data.staff) return null;
  if (!status.data.secondFactor) return <SecondFactorGate />;
  const tabs = visibleTabs(status.data);
  const tab = tabs.find((item) => item.key === search.tab)?.key ?? tabs[0]?.key ?? "overview";
  const go = (key: string) => onSearch({ tab: key, id: "", q: "", filter: "", page: "" });
  const props = { status: status.data, search, nav: onSearch };
  return (
    <div className="admin">
      <header className="admin-header">
        <div className="flex items-center gap-3">
          <Brand />
          <div>
            <h1>Operations</h1>
            <p>Vermaak staff · {staffRoleLabels[status.data.role ?? ""] ?? "Staff"} · every action here is recorded</p>
          </div>
        </div>
        <Button variant="outline" asChild>
          <Link to="/workspace">
            <ArrowLeft />
            Back to workspace
          </Link>
        </Button>
      </header>
      <nav className="admin-tabs" aria-label="Operations sections">
        {tabs.map((item) => (
          <Button key={item.key} variant="ghost" aria-current={tab === item.key ? "page" : undefined} className={tab === item.key ? "active" : ""} onClick={() => go(item.key)}>
            {item.label}
          </Button>
        ))}
      </nav>
      <main className="admin-body">
        {tab === "overview" && <Overview {...props} />}
        {tab === "organisations" && (search.id ? <OrganisationDetail {...props} id={search.id} /> : <Organisations {...props} />)}
        {tab === "users" && (search.id ? <UserDetail {...props} id={search.id} /> : <Users {...props} />)}
        {tab === "kyc" && <KycQueue {...props} />}
        {tab === "apps" && <Apps {...props} />}
        {tab === "support" && (search.id ? <Ticket {...props} id={search.id} /> : <Tickets {...props} />)}
        {tab === "plans" && <Plans {...props} />}
        {tab === "announcements" && <Announcements {...props} />}
        {tab === "health" && <Health {...props} />}
        {tab === "audit" && <Audit {...props} />}
        {tab === "staff" && <Staff {...props} />}
      </main>
    </div>
  );
}
type TabProps = { status: StaffStatus; search: AdminSearch; nav: Nav };

/** Staff must prove a second factor (an authenticator app code) before any staff permission works. */
function SecondFactorGate() {
  const client = useQueryClient();
  const fe = useFormErrors();
  const [state, setState] = useState<{ mode: "loading" | "intro" | "enrol" | "verify" | "error"; factorId: string; qr: string; secret: string }>({ mode: "loading", factorId: "", qr: "", secret: "" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const factors = await supabase.auth.mfa.listFactors();
      if (cancelled) return;
      if (factors.error) return setState((current) => ({ ...current, mode: "error" }));
      const verified = factors.data.totp.find((factor) => factor.status === "verified");
      if (verified) return setState({ mode: "verify", factorId: verified.id, qr: "", secret: "" });
      setState((current) => ({ ...current, mode: "intro" }));
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  async function begin() {
    setBusy(true);
    const factors = await supabase.auth.mfa.listFactors();
    for (const stale of (factors.data?.all ?? []).filter((factor) => factor.status !== "verified")) await supabase.auth.mfa.unenroll({ factorId: stale.id });
    const enrolled = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Vermaak staff ${new Date().toISOString().slice(0, 16)}` });
    setBusy(false);
    if (enrolled.error) return setState((current) => ({ ...current, mode: "error" }));
    setState({ mode: "enrol", factorId: enrolled.data.id, qr: enrolled.data.totp.qr_code, secret: enrolled.data.totp.secret });
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const valid = fe.check(z.object({ code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code from your authenticator app") }), { code: code.replace(/\s/g, "") });
    if (!valid) return;
    setBusy(true);
    try {
      const result = await supabase.auth.mfa.challengeAndVerify({ factorId: state.factorId, code: valid.code });
      if (result.error) throw new Error("That code was not accepted. Check the time on your phone and try the newest code.");
      await client.invalidateQueries({ queryKey: ["staff-status"] });
    } catch (cause) {
      fe.fail(cause, "The code could not be checked");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="admin">
      <form className="admin-gate platform-form" noValidate onSubmit={submit}>
        <ShieldCheck />
        <h1 className="text-lg font-semibold">{state.mode === "enrol" || state.mode === "intro" ? "Set up two-step sign-in" : "Confirm it is you"}</h1>
        {state.mode === "loading" && <p role="status">Preparing…</p>}
        {state.mode === "error" && <p role="alert">Two-step sign-in could not be started. Reload the page to try again.</p>}
        {state.mode === "intro" && (
          <>
            <p>The operations area is for Vermaak staff and needs a second sign-in step. You will need an authenticator app on your phone, such as Google Authenticator or Microsoft Authenticator.</p>
            <Button type="button" disabled={busy} onClick={() => void begin()}>
              {busy ? <LoaderCircle className="animate-spin" /> : null}Set up now
            </Button>
          </>
        )}
        {state.mode === "enrol" && (
          <>
            <p>The operations area needs a second step. Scan this code with an authenticator app such as Google Authenticator, then enter the 6-digit code it shows.</p>
            <img src={state.qr} alt="QR code to scan with your authenticator app" />
            <p>
              Cannot scan? Enter this key in the app: <code>{state.secret}</code>
            </p>
          </>
        )}
        {state.mode === "verify" && <p>Enter the 6-digit code from your authenticator app to open the operations area.</p>}
        {(state.mode === "enrol" || state.mode === "verify") && (
          <>
            <label>
              6-digit code
              <Input aria-label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus {...fe.field("code")} value={code} onChange={(event) => setCode(event.target.value)} />
              {fe.error("code")}
            </label>
            {fe.summary}
            <Button type="submit" disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : null}Continue
            </Button>
          </>
        )}
        <Button variant="link" asChild>
          <Link to="/workspace">Back to workspace</Link>
        </Button>
      </form>
    </div>
  );
}

function Heading({ title, lead, children }: { title: string; lead: string; children?: ReactNode }) {
  return (
    <div className="books-section-heading">
      <div>
        <h2>{title}</h2>
        <p>{lead}</p>
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}
function Details({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="admin-detail">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
function DateRange({ search, nav }: { search: AdminSearch; nav: Nav }) {
  const today = new Date().toISOString().slice(0, 10);
  const from = search.from ?? new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10);
  const to = search.to ?? today;
  return {
    from,
    to,
    node: (
      <div className="report-filters">
        <label>
          From
          <Input aria-label="From date" type="date" value={from} max={to} onChange={(event) => event.target.value && nav({ from: event.target.value, page: "" }, true)} />
        </label>
        <label>
          To
          <Input aria-label="To date" type="date" value={to} min={from} max={today} onChange={(event) => event.target.value && nav({ to: event.target.value, page: "" }, true)} />
        </label>
      </div>
    ),
  };
}

function Overview({ search, nav }: TabProps) {
  const range = DateRange({ search, nav });
  const view = useAdminView("overview", { from: range.from, to: range.to });
  const value = (key: string) => (view.isPending ? "…" : view.isError ? "—" : String(num(view.data, key)));
  const cards: [string, string, string][] = [
    ["Organisations", value("organisations"), `${value("newOrganisations")} new in this period · ${value("suspended")} suspended`],
    ["People with accounts", value("users"), `${value("signUps")} signed up in this period`],
    ["Active people", value("activeUsers"), "Signed in during this period"],
    ["Teams active this week", value("teamsActiveWeekly"), "Organisations where 2 or more members signed in over the last 7 days"],
    ["App activations", value("appActivations"), "Applications switched on in this period"],
    ["Books set up", `${value("booksSetUp")} of ${value("booksActive")}`, `${value("booksInvoicing")} have finalised an invoice`],
    ["Failed actions", value("failedActions"), "Errors reported from screens in this period"],
    ["Open tickets", value("openTickets"), `${value("kycWaiting")} KYC submissions waiting for review`],
  ];
  return (
    <>
      <Heading title="Overview" lead="Counts only. No customer financial records are shown here." />
      {range.node}
      {view.isError && <p role="alert" className="form-error">{view.error.message}</p>}
      <div className="books-metrics">
        {cards.map(([label, figure, detail]) => (
          <article className="books-metric" key={label}>
            <span>{label}</span>
            <strong>{figure}</strong>
            <small>{detail}</small>
          </article>
        ))}
      </div>
    </>
  );
}

function Organisations({ search, nav }: TabProps) {
  const page = Number(search.page ?? 0) || 0;
  const view = useAdminView("organisations", { search: search.q ?? "", filter: search.filter ?? "", offset: page * 50 });
  return (
    <>
      <Heading title="Organisations" lead="Find an organisation to see its profile, members, applications, plan and KYC status." />
      <div className="list-toolbar">
        <SearchBox label="Search organisations" value={search.q ?? ""} onChange={(q) => nav({ q, page: "" }, true)} />
        <label className="list-select">
          <span>Show</span>
          <select aria-label="Status" value={search.filter ?? ""} onChange={(event) => nav({ filter: event.target.value, page: "" })}>
            <option value="">All</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </label>
      </div>
      <DataList
        query={view}
        rows={rowsOf(view.data)}
        page={page}
        total={num(view.data, "total")}
        onPage={(next) => nav({ page: next ? String(next) : "" })}
        empty={search.q ? `Nothing matches “${search.q}”` : "No organisations yet"}
        emptyHint="Organisations appear here when customers create them."
        columns={[
          { head: "Organisation", cell: (row) => <Button variant="link" onClick={() => nav({ id: text(row, "id") })}>{text(row, "name")}</Button> },
          { head: "Industry", cell: (row) => <>{text(row, "industry")}<small className="table-secondary">{text(row, "country")}</small></> },
          { head: "Members", cell: (row) => String(num(row, "members")) },
          { head: "Plan", cell: (row) => text(row, "plan") },
          { head: "KYC", cell: (row) => kycLabels[text(row, "kyc")] ?? text(row, "kyc") },
          { head: "Status", cell: (row) => (text(row, "status") === "active" ? statusTag("Active", "good") : statusTag("Suspended", "warn")) },
          { head: "Created", cell: (row) => day(text(row, "created_at")) },
        ]}
      />
    </>
  );
}

function OrganisationDetail({ status, nav, id }: TabProps & { id: string }) {
  const view = useAdminView("organisation", { id });
  const run = useAdminAction();
  const [dialog, setDialog] = useState<"suspend" | "access" | "kyc" | "plan" | "app" | "books" | null>(null);
  const data = view.data;
  const suspended = text(data, "status") === "suspended";
  const plan = (data?.["plan"] ?? {}) as Row;
  const kyc = (data?.["kyc"] ?? null) as Row | null;
  const access = rowsOf(data, "access");
  const mine = access.find((grant) => grant["mine"] === true && text(grant, "status") === "approved" && Date.parse(text(grant, "expiresAt")) > Date.now());
  const waiting = access.find((grant) => grant["mine"] === true && text(grant, "status") === "requested");
  if (view.isPending) return <p role="status">Loading…</p>;
  if (view.isError || !data) return <p role="alert">{view.error?.message ?? "Not found"}</p>;
  return (
    <>
      <Heading title={text(data, "name")} lead={`${text(data, "industry")} · ${text(data, "country")} · created ${day(text(data, "createdAt"))}`}>
        <Button variant="outline" onClick={() => nav({ id: "" })}>
          <ArrowLeft />
          All organisations
        </Button>
        {staffCan(status, "orgs.suspend") && (
          <Button variant={suspended ? "default" : "destructive"} onClick={() => setDialog("suspend")}>
            {suspended ? "Reactivate" : "Suspend"}
          </Button>
        )}
      </Heading>
      <Details
        items={[
          ["Status", suspended ? "Suspended" : "Active"],
          ["Currency and time zone", `${text(data, "currency")} · ${text(data, "timeZone")}`],
          ["Legal entities", String(num(data, "entities"))],
          ["Plan", `${text(plan, "plan") || "free"} · ${text(plan, "status") || "active"}${text(plan, "trial_ends_on") ? ` · trial ends ${text(plan, "trial_ends_on")}` : ""}`],
          ["KYC", kycLabels[text(rowsOf(data, "kycReviews")[0], "decision") || text(kyc ?? undefined, "declaration_status") || "not_started"] ?? "Not started"],
        ]}
      />
      <div className="row-actions" style={{ justifyContent: "flex-start", marginBottom: 20 }}>
        {staffCan(status, "plans.manage") && <Button variant="outline" onClick={() => setDialog("plan")}>Change plan</Button>}
        {staffCan(status, "kyc.review") && text(kyc ?? undefined, "declaration_status") === "self_declared" && <Button variant="outline" onClick={() => setDialog("kyc")}>Review KYC</Button>}
        {staffCan(status, "apps.manage") && <Button variant="outline" onClick={() => setDialog("app")}>Application availability</Button>}
        {staffCan(status, "access.request") && !mine && !waiting && <Button variant="outline" onClick={() => setDialog("access")}>Ask the owner for read-only access</Button>}
        {waiting && statusTag("Access request sent, waiting for the owner", "warn")}
        {mine && (
          <Button onClick={() => setDialog("books")}>
            <Eye />
            View records (read-only until {when(text(mine, "expiresAt"))})
          </Button>
        )}
      </div>
      <p className="section-note">Invoices, ledgers, bank data and documents are not shown to staff. They can be viewed read-only only after an organisation owner approves a time-limited request.</p>
      <section className="report-section">
        <div className="section-title"><h2>Members</h2></div>
        <DataList
          query={view}
          rows={rowsOf(data, "members")}
          empty="No members"
          emptyHint=""
          columns={[
            { head: "Name", cell: (row) => (staffCan(status, "users.view") ? <Button variant="link" onClick={() => nav({ tab: "users", id: text(row, "userId") })}>{text(row, "name") || "Unnamed"}</Button> : text(row, "name")) },
            { head: "Email", cell: (row) => text(row, "email") },
            { head: "Roles", cell: (row) => text(row, "roles") },
            { head: "Status", cell: (row) => (text(row, "status") === "active" ? "Active" : "Deactivated") },
            { head: "Last sign-in", cell: (row) => day(text(row, "lastSignIn")) },
          ]}
        />
      </section>
      {rowsOf(data, "invitations").length > 0 && (
        <section className="report-section">
          <div className="section-title"><h2>Invitations</h2></div>
          <DataList
            query={view}
            rows={rowsOf(data, "invitations")}
            empty=""
            emptyHint=""
            columns={[
              { head: "Email", cell: (row) => text(row, "email") },
              { head: "Status", cell: (row) => (Date.parse(text(row, "expiresAt")) < Date.now() ? "Expired" : "Waiting") },
              { head: "Expires", cell: (row) => day(text(row, "expiresAt")) },
              { head: "Actions", cell: (row) => (staffCan(status, "users.manage") ? <Button variant="outline" size="sm" onClick={() => void run("invitation.renew", { id: text(row, "id") }).then(() => toast.success("Invitation renewed for 7 days")).catch((cause: unknown) => toast.error(cause instanceof Error ? cause.message : "Could not renew"))}>Send again</Button> : null) },
            ]}
          />
        </section>
      )}
      <section className="report-section">
        <div className="section-title"><h2>Applications</h2></div>
        <DataList
          query={view}
          rows={rowsOf(data, "apps")}
          empty=""
          emptyHint=""
          columns={[
            { head: "Application", cell: (row) => appName(text(row, "app")) },
            { head: "Release", cell: (row) => releaseLabels[text(row, "release")] ?? "" },
            { head: "Activated here", cell: (row) => (row["activated"] === true ? "Yes" : "No") },
            { head: "Availability", cell: (row) => (text(row, "access") === "blocked" ? statusTag("Blocked for this organisation", "warn") : text(row, "access") === "early_access" ? statusTag("Early access", "good") : "Standard") },
          ]}
        />
      </section>
      <section className="report-section">
        <div className="section-title"><h2>Activity in the last 30 days</h2></div>
        <DataList
          query={view}
          rows={rowsOf(data, "activity")}
          empty="No recorded activity"
          emptyHint="Counts of actions only; amounts and contents are not shown."
          columns={[
            { head: "Record", cell: (row) => text(row, "type").replaceAll("_", " ") },
            { head: "Action", cell: (row) => text(row, "action").replaceAll("_", " ") },
            { head: "Times", cell: (row) => String(num(row, "count")) },
            { head: "Last", cell: (row) => when(text(row, "last")) },
          ]}
        />
      </section>
      <section className="report-section">
        <div className="section-title"><h2>Support access and staff actions</h2></div>
        <DataList
          query={view}
          rows={[...access.map((grant) => ({ ...grant, kind: "access" })), ...rowsOf(data, "staffActions").map((item) => ({ ...item, kind: "action" }))]}
          empty="Nothing recorded"
          emptyHint="Access requests and staff actions on this organisation appear here."
          columns={[
            { head: "What", cell: (row) => (text(row, "kind") === "access" ? `Read-only access: ${text(row, "status")}` : text(row, "action")) },
            { head: "By", cell: (row) => text(row, "staffName") || text(row, "by") },
            { head: "Reason", cell: (row) => text(row, "reason") },
            { head: "When", cell: (row) => when(text(row, "createdAt") || text(row, "at")) },
            { head: "Actions", cell: (row) => (text(row, "kind") === "access" && row["mine"] === true && ["requested", "approved"].includes(text(row, "status")) ? <Button variant="ghost" size="sm" onClick={() => void run("access.end", { id: text(row, "id") }).then(() => toast.success("Access ended")).catch((cause: unknown) => toast.error(cause instanceof Error ? cause.message : "Could not end access"))}>End</Button> : null) },
          ]}
        />
      </section>
      {dialog === "suspend" && (
        <ReasonDialog
          title={suspended ? `Reactivate ${text(data, "name")}?` : `Suspend ${text(data, "name")}?`}
          description={suspended ? "Members can open the organisation again." : "Members will not be able to open the organisation or any of its applications. Nothing is deleted."}
          label={suspended ? "Reactivate" : "Suspend organisation"}
          schema={reasonSchema}
          base={{ id }}
          rows={[{ label: "Organisation", value: text(data, "name") }, { label: "Members affected", value: String(rowsOf(data, "members").length) }]}
          onRun={async (valid) => { await run(suspended ? "org.reactivate" : "org.suspend", valid); return suspended ? "Organisation reactivated" : "Organisation suspended"; }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "access" && (
        <ActionDialog
          title="Ask the owner for read-only access"
          description="The owner sees your name and reason, chooses how long, and can end it at any time. You will be able to view, never change, their records."
          fields={[{ name: "reason", label: "Why is access needed?", type: "textarea", placeholder: "Investigating ticket about a wrong balance" }]}
          initial={{ id, reason: "" }}
          schema={accessRequestSchema}
          submitLabel="Send request"
          onSubmit={async (valid) => { await run("access.request", valid); return "Request sent to the organisation owner"; }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "kyc" && kyc && (
        <ActionDialog
          title="Review business details"
          description="Your decision is recorded as “reviewed by Vermaak”, separately from the organisation’s own declaration."
          fields={[
            { name: "decision", label: "Decision", type: "select", options: [["", "Choose a decision"], ["approved", "Approve"], ["more_information", "Ask for more information"], ["rejected", "Do not approve"]] },
            { name: "notes", label: "Message to the organisation", type: "textarea" },
            { name: "internalNotes", label: "Internal note (staff only)", type: "textarea" },
          ]}
          initial={{ id, decision: "", notes: "", internalNotes: "" }}
          schema={kycDecisionSchema}
          submitLabel="Continue"
          confirm={(values) => ({ title: "Record this KYC decision?", label: "Record decision", description: "The organisation’s owners are told the outcome.", rows: [{ label: "Organisation", value: text(data, "name") }, { label: "Decision", value: kycLabels[String(values["decision"])] ?? "" }] })}
          onSubmit={async (valid) => { await run("kyc.decide", valid); return "Decision recorded"; }}
          onClose={() => setDialog(null)}
        >
          {() => (
            <Details
              items={(["legal_name", "trading_name", "business_type", "registration_number", "tax_id", "incorporation_date", "registered_address", "city", "country", "contact_name", "contact_email", "contact_phone", "business_description", "beneficial_owners"] as const).map((key) => [key.replaceAll("_", " "), text(kyc, key) || "—"])}
            />
          )}
        </ActionDialog>
      )}
      {dialog === "plan" && (
        <PlanDialog id={id} name={text(data, "name")} plan={plan} onClose={() => setDialog(null)} />
      )}
      {dialog === "app" && (
        <ActionDialog
          title="Application availability for this organisation"
          description="Block an application for this organisation, or give it early access to one that is not released to everyone."
          fields={[
            { name: "app", label: "Application", type: "select", options: [["", "Choose an application"], ...rowsOf(data, "apps").map((row) => [text(row, "app"), appName(text(row, "app"))] as const)] },
            { name: "access", label: "Availability", type: "select", options: [["", "Standard (follow the release status)"], ["early_access", "Early access"], ["blocked", "Blocked"]] },
            { name: "reason", label: "Reason", type: "textarea" },
          ]}
          initial={{ id, app: "", access: "", reason: "" }}
          schema={appAccessSchema}
          submitLabel="Continue"
          confirm={(values) => ({ title: "Change availability?", label: "Change", description: "Members are affected straight away. No data is deleted.", rows: [{ label: "Organisation", value: text(data, "name") }, { label: "Application", value: appName(String(values["app"])) }, { label: "Availability", value: String(values["access"]) === "blocked" ? "Blocked" : String(values["access"]) === "early_access" ? "Early access" : "Standard" }] })}
          onSubmit={async (valid) => { await run("app.access", valid); return "Availability changed"; }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "books" && <BooksAccess id={id} onClose={() => setDialog(null)} />}
    </>
  );
}

function PlanDialog({ id, name, plan, onClose }: { id: string; name: string; plan: Row; onClose: () => void }) {
  const run = useAdminAction();
  return (
    <ActionDialog
      title={`Plan for ${name}`}
      description="Plans are managed by hand. There is no online billing, and limits are recorded here but not yet enforced automatically."
      fields={[
        { name: "plan", label: "Plan", type: "select", options: [["free", "Free"], ["starter", "Starter"], ["business", "Business"], ["enterprise", "Enterprise"]] },
        { name: "status", label: "Subscription status", type: "select", options: [["trial", "Trial"], ["active", "Active"], ["past_due", "Payment overdue"], ["cancelled", "Cancelled"]] },
        { name: "trialEndsOn", label: "Trial ends (optional)", type: "date" },
        { name: "memberLimit", label: "Member limit (optional)", type: "number" },
        { name: "entityLimit", label: "Legal entity limit (optional)", type: "number" },
        { name: "notes", label: "Notes", type: "textarea" },
        { name: "reason", label: "Reason for this change", type: "textarea" },
      ]}
      initial={{ id, plan: text(plan, "plan") || "free", status: text(plan, "status") || "active", trialEndsOn: text(plan, "trial_ends_on"), memberLimit: text(plan, "member_limit"), entityLimit: text(plan, "legal_entity_limit"), notes: text(plan, "notes"), reason: "" }}
      schema={planSchema}
      submitLabel="Continue"
      confirm={(values) => ({ title: "Save this plan?", label: "Save plan", description: "The change is recorded in the audit log.", rows: [{ label: "Organisation", value: name }, { label: "Plan", value: String(values["plan"]) }, { label: "Status", value: String(values["status"]).replace("_", " ") }] })}
      onSubmit={async (valid) => { await run("plan.save", valid); return "Plan saved"; }}
      onClose={onClose}
    />
  );
}

function BooksAccess({ id, onClose }: { id: string; onClose: () => void }) {
  const load = useServerFn(viewCustomerBooks);
  const view = useQuery({ queryKey: ["admin", "books-access", id], queryFn: () => load({ data: { organisationId: id } }), retry: false, staleTime: 60_000, gcTime: 0 });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogTitle>Read-only records{view.data ? ` · ${text(view.data, "organisation")}` : ""}</DialogTitle>
        <DialogDescription>{view.isPending ? "Loading…" : view.isError ? view.error.message : `Approved by the owner until ${when(text(view.data, "expiresAt"))}. This look has been recorded for you and for the organisation. Nothing can be changed from here.`}</DialogDescription>
        {rowsOf(view.data, "entities").map((entity) => (
          <section className="report-section" key={text(entity, "name")}>
            <div className="section-title"><h2>{text(entity, "name")} · {text(entity, "currency")}</h2></div>
            {([["trialBalance", "Account balances", ["Account", "Debit", "Credit"]], ["invoices", "Latest invoices", ["Number", "Status", "Total"]], ["bills", "Latest bills", ["Number", "Status", "Total"]]] as const).map(([key, title, heads]) => (
              <div key={key}>
                <h3 className="text-sm font-semibold my-2">{title}</h3>
                <div className="data-table-wrap">
                  <table className="data-table">
                    <thead><tr>{heads.map((head) => <th key={head}>{head}</th>)}</tr></thead>
                    <tbody>
                      {rowsOf(entity, key).map((row, index) => (
                        <tr key={index}>
                          {key === "trialBalance" ? (
                            <><td>{text(row, "code")} · {text(row, "name")}</td><td>{formatMoney(num(row, "debit"), text(entity, "currency"))}</td><td>{formatMoney(num(row, "credit"), text(entity, "currency"))}</td></>
                          ) : (
                            <><td>{text(row, "number") || "Draft"}<small className="table-secondary">{text(row, "issue_date")}</small></td><td>{text(row, "status")}{text(row, "payment_status") ? ` · ${text(row, "payment_status").replace("_", " ")}` : ""}</td><td>{formatMoney(num(row, "total"), text(entity, "currency"))}<small className="table-secondary">{formatMoney(num(row, "amount_paid"), text(entity, "currency"))} paid</small></td></>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!rowsOf(entity, key).length && <p className="section-note">Nothing recorded.</p>}
                </div>
              </div>
            ))}
          </section>
        ))}
      </DialogContent>
    </Dialog>
  );
}

function Users({ search, nav }: TabProps) {
  const page = Number(search.page ?? 0) || 0;
  const view = useAdminView("users", { search: search.q ?? "", offset: page * 50 });
  return (
    <>
      <Heading title="Users" lead="Find a person by name or email. Passwords are never shown or set here." />
      <div className="list-toolbar">
        <SearchBox label="Search people" value={search.q ?? ""} onChange={(q) => nav({ q, page: "" }, true)} />
      </div>
      <DataList
        query={view}
        rows={rowsOf(view.data)}
        page={page}
        total={num(view.data, "total")}
        onPage={(next) => nav({ page: next ? String(next) : "" })}
        empty={search.q ? `Nothing matches “${search.q}”` : "No users yet"}
        emptyHint=""
        columns={[
          { head: "Name", cell: (row) => <Button variant="link" onClick={() => nav({ id: text(row, "id") })}>{text(row, "name") || "Unnamed"}</Button> },
          { head: "Email", cell: (row) => <>{text(row, "email")}<small className="table-secondary">{row["verified"] === true ? "Verified" : "Not verified"}</small></> },
          { head: "Organisations", cell: (row) => String(num(row, "organisations")) },
          { head: "Access", cell: (row) => (text(row, "access") === "deactivated" ? statusTag("Deactivated", "warn") : statusTag("Active", "good")) },
          { head: "Last sign-in", cell: (row) => day(text(row, "last_sign_in_at")) },
          { head: "Joined", cell: (row) => day(text(row, "created_at")) },
        ]}
      />
    </>
  );
}
function UserDetail({ status, nav, id }: TabProps & { id: string }) {
  const view = useAdminView("user", { id });
  const run = useAdminAction();
  const [dialog, setDialog] = useState<"access" | "reset" | null>(null);
  const data = view.data;
  if (view.isPending) return <p role="status">Loading…</p>;
  if (view.isError || !data) return <p role="alert">{view.error?.message ?? "Not found"}</p>;
  const deactivated = text((data["access"] ?? {}) as Row, "status") === "deactivated";
  const act = (action: AdminAction, payload: Record<string, unknown>, done: string) => void run(action, payload).then(() => toast.success(done)).catch((cause: unknown) => toast.error(cause instanceof Error ? cause.message : "This could not be completed"));
  return (
    <>
      <Heading title={text(data, "name") || "Unnamed user"} lead={`${text(data, "email")} · joined ${day(text(data, "createdAt"))}`}>
        <Button variant="outline" onClick={() => nav({ id: "" })}><ArrowLeft />All users</Button>
        {staffCan(status, "users.manage") && <Button variant="outline" onClick={() => setDialog("reset")}>Send password reset email</Button>}
        {staffCan(status, "users.manage") && <Button variant={deactivated ? "default" : "destructive"} onClick={() => setDialog("access")}>{deactivated ? "Reactivate access" : "Deactivate access"}</Button>}
      </Heading>
      <Details items={[["Access", deactivated ? "Deactivated" : "Active"], ["Email", data["verified"] === true ? "Verified" : "Not verified"], ["Last sign-in", when(text(data, "lastSignIn"))], ["Phone", text(data, "telephone") || "—"], ["Job title", text(data, "jobTitle") || "—"], ["Staff role", staffRoleLabels[text(data, "staffRole")] ?? "Not staff"]]} />
      <section className="report-section">
        <div className="section-title"><h2>Organisations</h2></div>
        <DataList
          query={view}
          rows={rowsOf(data, "memberships")}
          empty="Not a member of any organisation"
          emptyHint=""
          columns={[
            { head: "Organisation", cell: (row) => (staffCan(status, "orgs.view") ? <Button variant="link" onClick={() => nav({ tab: "organisations", id: text(row, "organisationId") })}>{text(row, "organisation")}</Button> : text(row, "organisation")) },
            { head: "Roles", cell: (row) => text(row, "roles") },
            { head: "Membership", cell: (row) => (text(row, "status") === "active" ? "Active" : "Deactivated") },
            { head: "Organisation status", cell: (row) => (text(row, "organisationStatus") === "active" ? "Active" : "Suspended") },
          ]}
        />
      </section>
      {rowsOf(data, "invitations").length > 0 && (
        <section className="report-section">
          <div className="section-title"><h2>Invitations waiting</h2></div>
          <DataList
            query={view}
            rows={rowsOf(data, "invitations")}
            empty=""
            emptyHint=""
            columns={[
              { head: "Organisation", cell: (row) => text(row, "organisation") },
              { head: "Expires", cell: (row) => day(text(row, "expiresAt")) },
              { head: "Actions", cell: (row) => (staffCan(status, "users.manage") ? <Button variant="outline" size="sm" onClick={() => act("invitation.renew", { id: text(row, "id") }, "Invitation renewed for 7 days")}>Send again</Button> : null) },
            ]}
          />
        </section>
      )}
      {dialog === "access" && (
        <ReasonDialog
          title={deactivated ? "Reactivate this person’s access?" : "Deactivate this person’s access?"}
          description={deactivated ? "They can open their organisations again." : "They will not be able to open any organisation. Their account and records are kept."}
          label={deactivated ? "Reactivate" : "Deactivate access"}
          schema={reasonSchema}
          base={{ id }}
          rows={[{ label: "Person", value: text(data, "name") || text(data, "email") }, { label: "Email", value: text(data, "email") }]}
          onRun={async (valid) => { await run(deactivated ? "user.reactivate" : "user.deactivate", valid); return deactivated ? "Access reactivated" : "Access deactivated"; }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "reset" && (
        <ReasonDialog
          title="Send a password reset email?"
          description="The person receives an email with a link to choose a new password themselves. You never see or set their password."
          label="Send reset email"
          schema={reasonSchema}
          base={{ id }}
          rows={[{ label: "Person", value: text(data, "name") || text(data, "email") }, { label: "Email", value: text(data, "email") }]}
          onRun={async (valid) => { await run("user.password_reset", valid); return "Password reset email requested"; }}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}

function KycQueue({ search, nav }: TabProps) {
  const view = useAdminView("kyc", { search: search.q ?? "" });
  return (
    <>
      <Heading title="KYC review" lead="Organisations that have declared their business details. Open one to review it." />
      <div className="list-toolbar"><SearchBox label="Search organisations" value={search.q ?? ""} onChange={(q) => nav({ q }, true)} /></div>
      <DataList
        query={view}
        rows={rowsOf(view.data)}
        empty="Nothing to review"
        emptyHint="Submissions appear here when an organisation declares its details."
        columns={[
          { head: "Organisation", cell: (row) => <Button variant="link" onClick={() => nav({ tab: "organisations", id: text(row, "id") })}>{text(row, "name")}</Button> },
          { head: "Legal name", cell: (row) => <>{text(row, "legal_name")}<small className="table-secondary">{text(row, "business_type")} · {text(row, "country")}</small></> },
          { head: "Declared", cell: (row) => day(text(row, "declared_at")) },
          { head: "Status", cell: (row) => (row["waiting"] === true ? statusTag("Waiting for review", "warn") : statusTag(kycLabels[text(row, "decision")] ?? "Reviewed", "good")) },
        ]}
      />
    </>
  );
}

function Apps(_: TabProps) {
  const view = useAdminView("apps");
  const run = useAdminAction();
  const [target, setTarget] = useState<{ row: Row; kind: "release" | "flag" } | null>(null);
  return (
    <>
      <Heading title="Applications" lead="Release status, feature switches and who asked to be told about new applications." />
      <DataList
        query={view}
        rows={rowsOf(view.data)}
        empty=""
        emptyHint=""
        columns={[
          { head: "Application", cell: (row) => <>{appName(text(row, "app"))}<small className="table-secondary">{row["built"] === true ? "Built" : "Not built yet"}</small></> },
          { head: "Release", cell: (row) => statusTag(releaseLabels[text(row, "release")] ?? "", text(row, "release") === "released" ? "good" : text(row, "release") === "paused" ? "warn" : "muted") },
          { head: "Active organisations", cell: (row) => String(num(row, "activeOrganisations")) },
          { head: "“Notify me” requests", cell: (row) => String(num(row, "notify")) },
          { head: "Feature switches", cell: (row) => Object.keys((row["flags"] ?? {}) as Record<string, unknown>).join(", ") || "None" },
          { head: "Actions", cell: (row) => <span className="row-actions"><Button variant="outline" size="sm" onClick={() => setTarget({ row, kind: "release" })}>Release status</Button><Button variant="ghost" size="sm" onClick={() => setTarget({ row, kind: "flag" })}>Feature switch</Button></span> },
        ]}
      />
      <section className="report-section">
        <div className="section-title"><h2>Open requests from customers</h2></div>
        <DataList
          query={view}
          rows={rowsOf(view.data, "requests")}
          empty="No open requests"
          emptyHint="“Notify me” and activation requests appear here."
          columns={[
            { head: "Application", cell: (row) => appName(text(row, "app")) },
            { head: "Request", cell: (row) => (text(row, "kind") === "notify" ? "Notify me when available" : "Activation requested from their manager") },
            { head: "From", cell: (row) => <>{text(row, "person")}<small className="table-secondary">{text(row, "organisation")}</small></> },
            { head: "When", cell: (row) => day(text(row, "created_at")) },
          ]}
        />
      </section>
      <section className="report-section">
        <div className="section-title"><h2>Per-organisation availability</h2></div>
        <DataList
          query={view}
          rows={rowsOf(view.data, "access")}
          empty="No exceptions"
          emptyHint="Change availability from an organisation’s page."
          columns={[
            { head: "Organisation", cell: (row) => text(row, "organisation") },
            { head: "Application", cell: (row) => appName(text(row, "app")) },
            { head: "Availability", cell: (row) => (text(row, "access") === "blocked" ? "Blocked" : "Early access") },
            { head: "Reason", cell: (row) => text(row, "reason") },
          ]}
        />
      </section>
      {target?.kind === "release" && (
        <ActionDialog
          title={`Release status of ${appName(text(target.row, "app"))}`}
          description={target.row["built"] === true ? "Paused blocks everyone. Early access opens it only for organisations you allow." : "This application has not been built yet, so it can only be Coming soon."}
          fields={[{ name: "status", label: "Release status", type: "select", options: Object.entries(releaseLabels) as [string, string][] }, { name: "reason", label: "Reason", type: "textarea" }]}
          initial={{ app: text(target.row, "app"), status: text(target.row, "release"), reason: "" }}
          schema={releaseSchema}
          submitLabel="Continue"
          confirm={(values) => ({ title: "Change the release status?", label: "Change status", description: "This affects every organisation straight away. No data is deleted.", rows: [{ label: "Application", value: appName(text(target.row, "app")) }, { label: "From", value: releaseLabels[text(target.row, "release")] ?? "" }, { label: "To", value: releaseLabels[String(values["status"])] ?? "" }] })}
          onSubmit={async (valid) => { await run("app.release", valid); return "Release status changed"; }}
          onClose={() => setTarget(null)}
        />
      )}
      {target?.kind === "flag" && (
        <ActionDialog
          title={`Feature switch for ${appName(text(target.row, "app"))}`}
          description="A named switch that the application can check. Turning it off removes it."
          fields={[{ name: "flag", label: "Switch name", placeholder: "new_reports" }, { name: "on", label: "Switched on", type: "checkbox" }]}
          initial={{ app: text(target.row, "app"), flag: "", on: true, reason: "" }}
          schema={flagSchema}
          submitLabel="Save switch"
          onSubmit={async (valid) => { await run("app.flag", valid); return "Feature switch saved"; }}
          onClose={() => setTarget(null)}
        />
      )}
    </>
  );
}

function Tickets({ search, nav }: TabProps) {
  const page = Number(search.page ?? 0) || 0;
  const filter = search.filter ?? "open";
  const view = useAdminView("tickets", { search: search.q ?? "", filter: filter === "all" ? "" : filter, offset: page * 50 });
  return (
    <>
      <Heading title="Support" lead="Messages customers sent from the Help menu." />
      <div className="list-toolbar">
        <SearchBox label="Search tickets" value={search.q ?? ""} onChange={(q) => nav({ q, page: "" }, true)} />
        <label className="list-select">
          <span>Show</span>
          <select aria-label="Ticket status" value={filter} onChange={(event) => nav({ filter: event.target.value, page: "" })}>
            <option value="open">Open</option>
            <option value="all">All</option>
            {Object.entries(ticketStatusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
      </div>
      <DataList
        query={view}
        rows={rowsOf(view.data)}
        page={page}
        total={num(view.data, "total")}
        onPage={(next) => nav({ page: next ? String(next) : "" })}
        empty="No tickets here"
        emptyHint="New messages from customers appear at the top."
        columns={[
          { head: "Subject", cell: (row) => <Button variant="link" onClick={() => nav({ id: text(row, "id") })}>{text(row, "subject")}</Button> },
          { head: "From", cell: (row) => <>{text(row, "person")}<small className="table-secondary">{text(row, "organisation")}</small></> },
          { head: "Category", cell: (row) => text(row, "category") },
          { head: "Priority", cell: (row) => statusTag(text(row, "priority"), ["high", "urgent"].includes(text(row, "priority")) ? "warn" : "muted") },
          { head: "Status", cell: (row) => ticketStatusLabels[text(row, "status")] ?? "" },
          { head: "Assigned to", cell: (row) => text(row, "assignee") || "Nobody" },
          { head: "Received", cell: (row) => day(text(row, "created_at")) },
        ]}
      />
    </>
  );
}
function Ticket({ status, nav, id }: TabProps & { id: string }) {
  const view = useAdminView("ticket", { id });
  const staff = useAdminView("tickets", { filter: "none" });
  const run = useAdminAction();
  const fe = useFormErrors();
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const data = view.data;
  if (view.isPending) return <p role="status">Loading…</p>;
  if (view.isError || !data) return <p role="alert">{view.error?.message ?? "Not found"}</p>;
  const canManage = staffCan(status, "support.manage");
  const update = (changes: Record<string, string>) => void run("ticket.update", { id, ...changes }).then(() => toast.success("Ticket updated")).catch((cause: unknown) => toast.error(cause instanceof Error ? cause.message : "The ticket could not be updated"));
  async function send(event: React.FormEvent) {
    event.preventDefault();
    const valid = fe.check(ticketReplySchema, { id, body, internal });
    if (!valid) return;
    setBusy(true);
    try {
      await run("ticket.reply", valid);
      setBody("");
      toast.success(internal ? "Internal note saved" : "Reply sent to the customer");
    } catch (cause) {
      fe.fail(cause, "The message could not be saved");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Heading title={text(data, "subject")} lead={`${text(data, "person")} · ${text(data, "email")}${text(data, "organisation") ? ` · ${text(data, "organisation")}` : ""} · ${when(text(data, "createdAt"))}`}>
        <Button variant="outline" onClick={() => nav({ id: "" })}><ArrowLeft />All tickets</Button>
      </Heading>
      <div className="list-toolbar">
        {([["status", "Status", Object.entries(ticketStatusLabels)], ["priority", "Priority", [["low", "Low"], ["normal", "Normal"], ["high", "High"], ["urgent", "Urgent"]]], ["assigneeId", "Assigned to", [["", "Nobody"], ...rowsOf(staff.data, "staff").map((row) => [text(row, "id"), text(row, "name") || "Staff member"])]]] as [string, string, string[][]][]).map(([key, label, options]) => (
          <label className="list-select" key={key}>
            <span>{label}</span>
            <select aria-label={label} disabled={!canManage} value={text(data, key)} onChange={(event) => update({ [key]: event.target.value })}>
              {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
          </label>
        ))}
      </div>
      <ul className="thread">
        <li><small>{text(data, "person")} · {text(data, "category")}</small><p>{text(data, "message")}</p></li>
        {rowsOf(data, "messages").map((message) => (
          <li key={text(message, "id")} className={message["internal"] === true ? "internal" : message["fromStaff"] === true ? "from-staff" : ""}>
            <small>{text(message, "author")} · {message["internal"] === true ? "Internal note" : message["fromStaff"] === true ? "Reply to customer" : "Customer"} · {when(text(message, "at"))}</small>
            <p>{text(message, "body")}</p>
          </li>
        ))}
      </ul>
      {canManage && (
        <form className="platform-form mt-5" noValidate onSubmit={send}>
          <label>
            {internal ? "Internal note" : "Reply to the customer"}
            <Textarea aria-label="Message" rows={4} maxLength={4000} {...fe.field("body")} value={body} onChange={(event) => setBody(event.target.value)} />
            {fe.error("body")}
          </label>
          <label className="settings-checkbox">
            <input type="checkbox" checked={internal} onChange={(event) => setInternal(event.target.checked)} />
            <span>Internal note: staff only, the customer never sees it</span>
          </label>
          {fe.summary}
          <div className="form-actions"><Button type="submit" disabled={busy}>{busy ? <LoaderCircle className="animate-spin" /> : null}{internal ? "Save note" : "Send reply"}</Button></div>
        </form>
      )}
    </>
  );
}

function Plans({ status, search, nav }: TabProps) {
  const page = Number(search.page ?? 0) || 0;
  const view = useAdminView("plans", { search: search.q ?? "", filter: search.filter ?? "", offset: page * 50 });
  const [editing, setEditing] = useState<Row | null>(null);
  return (
    <>
      <Heading title="Plans" lead="Plan, trial, limits and subscription status, managed by hand. There is no online billing." />
      <div className="list-toolbar">
        <SearchBox label="Search organisations" value={search.q ?? ""} onChange={(q) => nav({ q, page: "" }, true)} />
        <label className="list-select">
          <span>Plan</span>
          <select aria-label="Plan" value={search.filter ?? ""} onChange={(event) => nav({ filter: event.target.value, page: "" })}>
            <option value="">All plans</option>
            {["free", "starter", "business", "enterprise"].map((plan) => <option key={plan} value={plan}>{plan}</option>)}
          </select>
        </label>
      </div>
      <DataList
        query={view}
        rows={rowsOf(view.data)}
        page={page}
        total={num(view.data, "total")}
        onPage={(next) => nav({ page: next ? String(next) : "" })}
        empty="No organisations"
        emptyHint=""
        columns={[
          { head: "Organisation", cell: (row) => text(row, "name") },
          { head: "Plan", cell: (row) => text(row, "plan") },
          { head: "Status", cell: (row) => <>{text(row, "status").replace("_", " ")}{text(row, "trial_ends_on") && <small className="table-secondary">Trial ends {text(row, "trial_ends_on")}</small>}</> },
          { head: "Members", cell: (row) => `${num(row, "members")}${text(row, "member_limit") ? ` of ${text(row, "member_limit")}` : ""}` },
          { head: "Legal entities", cell: (row) => `${num(row, "entities")}${text(row, "legal_entity_limit") ? ` of ${text(row, "legal_entity_limit")}` : ""}` },
          { head: "Actions", cell: (row) => (staffCan(status, "plans.manage") ? <Button variant="outline" size="sm" onClick={() => setEditing(row)}>Change</Button> : null) },
        ]}
      />
      {editing && <PlanDialog id={text(editing, "id")} name={text(editing, "name")} plan={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function Announcements(_: TabProps) {
  const view = useAdminView("announcements");
  const run = useAdminAction();
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [find, setFind] = useState("");
  const orgs = useAdminView("organisations", { search: find }, adding);
  return (
    <>
      <Heading title="Announcements" lead="Notices shown at the top of the workspace, to everyone or to chosen organisations.">
        <Button onClick={() => { setPicked({}); setAdding(true); }}><Plus />New announcement</Button>
      </Heading>
      <DataList
        query={view}
        rows={rowsOf(view.data)}
        empty="No announcements yet"
        emptyHint="Use an announcement for planned maintenance or important news."
        columns={[
          { head: "Title", cell: (row) => <>{text(row, "title")}<small className="table-secondary">{text(row, "body")}</small></> },
          { head: "Kind", cell: (row) => (text(row, "kind") === "maintenance" ? "Maintenance" : "Information") },
          { head: "Shown to", cell: (row) => (text(row, "audience") === "all" ? "Everyone" : `${num(row, "organisations")} organisations`) },
          { head: "Period", cell: (row) => <>{when(text(row, "starts_at"))}<small className="table-secondary">until {when(text(row, "ends_at"))}</small></> },
          { head: "State", cell: (row) => statusTag(text(row, "state"), text(row, "state") === "live" ? "good" : "muted") },
          { head: "Actions", cell: (row) => (["live", "scheduled"].includes(text(row, "state")) ? <Button variant="ghost" size="sm" onClick={() => void run("announcement.cancel", { id: text(row, "id") }).then(() => toast.success("Announcement removed")).catch((cause: unknown) => toast.error(cause instanceof Error ? cause.message : "Could not remove"))}>Remove</Button> : null) },
        ]}
      />
      {adding && (
        <ActionDialog
          title="New announcement"
          description="It appears at the top of the workspace straight away and disappears at the end time."
          fields={[
            { name: "title", label: "Title" },
            { name: "kind", label: "Kind", type: "select", options: [["info", "Information"], ["maintenance", "Maintenance notice"]] },
            { name: "body", label: "Message", type: "textarea" },
            { name: "endsAt", label: "Show until (date)", type: "date" },
            { name: "audience", label: "Show to", type: "select", options: [["all", "Everyone"], ["selected", "Chosen organisations"]] },
          ]}
          initial={{ title: "", body: "", kind: "info", audience: "all", endsAt: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10) }}
          schema={z.any().transform((values: Record<string, unknown>) => ({ ...values, endsAt: values["endsAt"] ? `${String(values["endsAt"])}T23:59:59Z` : "", organisationIds: values["audience"] === "selected" ? Object.keys(picked) : [] })).pipe(announcementSchema)}
          submitLabel="Continue"
          confirm={(values) => ({ title: "Publish this announcement?", label: "Publish", description: "Members will see it at the top of their workspace.", rows: [{ label: "Title", value: String(values["title"]) }, { label: "Shown to", value: values["audience"] === "all" ? "Everyone" : `${Object.keys(picked).length} organisations` }, { label: "Until", value: String(values["endsAt"]) }] })}
          onSubmit={async (valid) => { await run("announcement.save", valid); return "Announcement published"; }}
          onClose={() => setAdding(false)}
        >
          {(values) =>
            values["audience"] === "selected" ? (
              <div data-field="organisationIds">
                <SearchBox label="Find organisations" value={find} onChange={setFind} />
                <div className="org-pick">
                  {Object.entries(picked).map(([id, name]) => (
                    <label className="settings-checkbox" key={id}>
                      <input type="checkbox" checked onChange={() => setPicked(Object.fromEntries(Object.entries(picked).filter(([key]) => key !== id)))} />
                      <span>{name}</span>
                    </label>
                  ))}
                  {rowsOf(orgs.data).filter((row) => !(text(row, "id") in picked)).map((row) => (
                    <label className="settings-checkbox" key={text(row, "id")}>
                      <input type="checkbox" checked={false} onChange={() => setPicked({ ...picked, [text(row, "id")]: text(row, "name") })} />
                      <span>{text(row, "name")}</span>
                    </label>
                  ))}
                </div>
              </div>
            ) : null
          }
        </ActionDialog>
      )}
    </>
  );
}

const eventLabels: Record<string, string> = { client_error: "Screen error", failed_action: "Failed action", import_failure: "Import failure", email_failure: "Email failure" };
function Health({ search, nav }: TabProps) {
  const range = DateRange({ search, nav });
  const page = Number(search.page ?? 0) || 0;
  const view = useAdminView("health", { from: range.from, to: range.to, filter: search.filter ?? "", offset: page * 50 });
  const counts = (view.data?.["counts"] ?? {}) as Row;
  return (
    <>
      <Heading title="System health" lead="Errors and failed actions reported from customers’ screens. No form contents, passwords or keys are recorded." />
      {range.node}
      <div className="books-metrics">
        {Object.entries(eventLabels).map(([key, label]) => (
          <article className="books-metric" key={key}>
            <span>{label}s</span>
            <strong>{view.isPending ? "…" : num(counts, key)}</strong>
            <small>{key === "email_failure" ? "No emails are sent yet, because no sender domain is verified" : "In this period"}</small>
          </article>
        ))}
        <article className="books-metric">
          <span>Repeating documents failing</span>
          <strong>{view.isPending ? "…" : num(view.data, "recurringFailures")}</strong>
          <small>Schedules whose last draft could not be created</small>
        </article>
      </div>
      <div className="list-toolbar">
        <label className="list-select">
          <span>Show</span>
          <select aria-label="Event kind" value={search.filter ?? ""} onChange={(event) => nav({ filter: event.target.value, page: "" })}>
            <option value="">All events</option>
            {Object.entries(eventLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
      </div>
      <DataList
        query={view}
        rows={rowsOf(view.data)}
        page={page}
        total={num(view.data, "total")}
        onPage={(next) => nav({ page: next ? String(next) : "" })}
        empty="Nothing reported in this period"
        emptyHint="Errors and failed actions appear here as they happen."
        columns={[
          { head: "When", cell: (row) => when(text(row, "created_at")) },
          { head: "Kind", cell: (row) => eventLabels[text(row, "kind")] ?? "" },
          { head: "What happened", cell: (row) => text(row, "message") },
          { head: "Where", cell: (row) => text(row, "place") || "—" },
          { head: "Organisation", cell: (row) => text(row, "organisation") || "—" },
        ]}
      />
    </>
  );
}

function Audit({ search, nav }: TabProps) {
  const page = Number(search.page ?? 0) || 0;
  const view = useAdminView("audit", { search: search.q ?? "", offset: page * 50 });
  return (
    <>
      <Heading title="Audit log" lead="Every staff action: who, when, what, why, and the values before and after. It cannot be edited or deleted." />
      <div className="list-toolbar"><SearchBox label="Search actions and reasons" value={search.q ?? ""} onChange={(q) => nav({ q, page: "" }, true)} /></div>
      <DataList
        query={view}
        rows={rowsOf(view.data)}
        page={page}
        total={num(view.data, "total")}
        onPage={(next) => nav({ page: next ? String(next) : "" })}
        empty="No staff actions yet"
        emptyHint=""
        columns={[
          { head: "When", cell: (row) => when(text(row, "created_at")) },
          { head: "Who", cell: (row) => <>{text(row, "actor") || "Staff"}<small className="table-secondary">{staffRoleLabels[text(row, "actor_role")] ?? ""}</small></> },
          { head: "Action", cell: (row) => <>{text(row, "action")}<small className="table-secondary">{text(row, "target_type")}{text(row, "organisation") ? ` · ${text(row, "organisation")}` : ""}</small></> },
          { head: "Reason", cell: (row) => text(row, "reason") || "—" },
          { head: "Before", cell: (row) => describeChange(row["before_value"]) },
          { head: "After", cell: (row) => describeChange(row["after_value"]) },
        ]}
      />
    </>
  );
}

function Staff(_: TabProps) {
  const view = useAdminView("staff");
  const run = useAdminAction();
  const [dialog, setDialog] = useState<{ kind: "add" } | { kind: "role" | "remove"; row: Row } | null>(null);
  const me = text(view.data, "me");
  const roleOptions = staffRoles.map((role) => [role, `${staffRoleLabels[role]}: ${staffRoleNotes[role]}`] as const);
  return (
    <>
      <Heading title="Staff" lead="Approved staff can use any email domain, including Gmail and Outlook. Only a Super Admin can grant staff access; nobody can change their own access.">
        <Button onClick={() => setDialog({ kind: "add" })}><Plus />Add staff member</Button>
      </Heading>
      <DataList
        query={view}
        rows={rowsOf(view.data)}
        empty=""
        emptyHint=""
        columns={[
          { head: "Name", cell: (row) => <>{text(row, "name") || "Unnamed"}{text(row, "id") === me && <small className="table-secondary">You</small>}</> },
          { head: "Email", cell: (row) => text(row, "email") },
          { head: "Role", cell: (row) => staffRoleLabels[text(row, "role")] ?? "" },
          { head: "Two-step sign-in", cell: (row) => (row["secondFactor"] === true ? statusTag("Set up", "good") : statusTag("Not set up yet", "warn")) },
          { head: "Status", cell: (row) => (text(row, "status") === "active" ? "Active" : "Removed") },
          { head: "Actions", cell: (row) => (text(row, "id") !== me ? <span className="row-actions"><Button variant="outline" size="sm" onClick={() => setDialog({ kind: "role", row })}>{text(row, "status") === "active" ? "Change role" : "Add back"}</Button>{text(row, "status") === "active" && <Button variant="ghost" size="sm" onClick={() => setDialog({ kind: "remove", row })}>Remove</Button>}</span> : null) },
        ]}
      />
      {dialog?.kind === "add" && (
        <ActionDialog
          title="Add a staff member"
          description="Use their existing, verified account email from any domain; a Vermaak company email is not required. Choose Super Admin only for someone who should manage all staff. Two-step sign-in is still required."
          fields={[{ name: "email", label: "Their account email" }, { name: "role", label: "Role", type: "select", options: roleOptions }, { name: "reason", label: "Reason", type: "textarea" }]}
          initial={{ email: "", role: "read_only", reason: "" }}
          schema={staffAddSchema}
          submitLabel="Continue"
          confirm={(values) => ({ title: "Give this person staff access?", label: "Add staff member", description: "They will be able to open the operations area with this role.", rows: [{ label: "Email", value: String(values["email"]) }, { label: "Role", value: staffRoleLabels[String(values["role"])] ?? "" }] })}
          onSubmit={async (valid) => { await run("staff.add", valid); return "Staff member added"; }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "role" && (
        <ActionDialog
          title={`Role for ${text(dialog.row, "name") || text(dialog.row, "email")}`}
          description="The new role applies the next time they open a page."
          fields={[{ name: "role", label: "Role", type: "select", options: roleOptions }, { name: "reason", label: "Reason", type: "textarea" }]}
          initial={{ id: text(dialog.row, "id"), role: text(dialog.row, "role"), reason: "" }}
          schema={staffRoleSchema}
          submitLabel="Continue"
          confirm={(values) => ({ title: "Change this staff role?", label: "Change role", description: "The change is recorded in the audit log.", rows: [{ label: "Person", value: text(dialog.row, "name") || text(dialog.row, "email") }, { label: "From", value: staffRoleLabels[text(dialog.row, "role")] ?? "" }, { label: "To", value: staffRoleLabels[String(values["role"])] ?? "" }] })}
          onSubmit={async (valid) => { await run("staff.role", valid); return "Role changed"; }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "remove" && (
        <ReasonDialog
          title={`Remove ${text(dialog.row, "name") || text(dialog.row, "email")} from staff?`}
          description="They lose all access to the operations area straight away. Their customer account is not affected."
          label="Remove from staff"
          schema={reasonSchema}
          base={{ id: text(dialog.row, "id") }}
          rows={[{ label: "Person", value: text(dialog.row, "name") || text(dialog.row, "email") }, { label: "Role", value: staffRoleLabels[text(dialog.row, "role")] ?? "" }]}
          onRun={async (valid) => { await run("staff.remove", valid); return "Removed from staff"; }}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}
