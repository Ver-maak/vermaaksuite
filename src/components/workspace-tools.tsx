import { useEffect, useState } from "react";
import { MyRequests } from "./workspace-notices";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Bell, BookOpenText, Check, CircleHelp, LifeBuoy, LoaderCircle, Search, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { applications, type ReleasedApplication } from "@/lib/applications";
import { createSupportRequest, markNotificationsRead, savePreferences } from "@/lib/home.functions";
import { notificationsOptions, searchOptions, supportOptions } from "@/lib/home.queries";
import {
  notificationKinds,
  notificationLabels,
  readNotificationPreferences,
  supportCategories,
  supportSchema,
  type SearchResult,
} from "@/lib/home";
import { useFormErrors } from "@/hooks/use-form-errors";

const pages = [
  { title: "Dashboard", to: "/workspace" },
  { title: "Organisation", to: "/organisation" },
  { title: "Team & access", to: "/team" },
  { title: "Organisation KYC", to: "/organisation-kyc" },
  { title: "App Library", to: "/applications" },
  { title: "My profile", to: "/profile" },
] as const;
const resultLabel: Record<SearchResult["type"], string> = {
  member: "Team",
  customer: "Customer",
  supplier: "Supplier",
  invoice: "Invoice",
  bill: "Bill",
};
function resultTarget(result: SearchResult) {
  if (result.type === "member") return { to: "/team" as const, extra: {} };
  const entity = result.entity ? { entity: result.entity } : {};
  if (result.type === "customer")
    return { to: "/books" as const, extra: { section: "sales", tab: "customers", record: result.id } };
  if (result.type === "supplier")
    return { to: "/books" as const, extra: { section: "purchases", tab: "suppliers", record: result.id } };
  if (result.type === "invoice")
    return { to: "/books" as const, extra: { section: "sales", tab: "invoices", record: result.id, ...entity } };
  return { to: "/books" as const, extra: { section: "purchases", tab: "bills", record: result.id, ...entity } };
}

/** Finds pages, applications, people and Books records the member is permitted to see. */
export function GlobalSearch({ organisationId, apps }: { organisationId: string; apps: ReleasedApplication[] }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const search = organisationId ? { org: organisationId } : {};
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const results = useQuery({
    ...searchOptions(organisationId, query),
    enabled: open && Boolean(organisationId) && query.length >= 2,
  });
  const needle = text.trim().toLowerCase();
  const pageHits = needle ? pages.filter((page) => page.title.toLowerCase().includes(needle)) : pages;
  const appHits = applications.filter(
    (app) => needle && [app.name, app.detail].some((value) => value.toLowerCase().includes(needle)),
  );
  const close = () => {
    setOpen(false);
    setText("");
  };
  const nothing =
    needle.length >= 2 && !pageHits.length && !appHits.length && results.isSuccess && !results.data.length;
  return (
    <>
      <Button variant="outline" className="search-trigger" onClick={() => setOpen(true)} aria-label="Search">
        <Search />
        <span>Search</span>
        <kbd>Ctrl K</kbd>
      </Button>
      <Dialog open={open} onOpenChange={(value) => (value ? setOpen(true) : close())}>
        <DialogContent className="search-dialog">
          <DialogTitle>Search your workspace</DialogTitle>
          <DialogDescription>Pages, applications, people, customers, suppliers, invoices and bills.</DialogDescription>
          <Input
            autoFocus
            type="search"
            aria-label="Search your workspace"
            placeholder="Type at least 2 letters…"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <div className="search-results">
            {pageHits.length > 0 && <h3>Pages</h3>}
            {pageHits.map((page) => (
              <Link key={page.to} to={page.to} search={search} onClick={close} className="search-result">
                <strong>{page.title}</strong>
                <small>Page</small>
              </Link>
            ))}
            {appHits.length > 0 && <h3>Applications</h3>}
            {appHits.map((app) => {
              const mine = apps.find((item) => item.key === app.key);
              return mine ? (
                <Link key={app.key} to={mine.path} search={search} onClick={close} className="search-result">
                  <strong>{app.name}</strong>
                  <small>Open application</small>
                </Link>
              ) : (
                <Link key={app.key} to="/applications" search={search} onClick={close} className="search-result">
                  <strong>{app.name}</strong>
                  <small>In the App Library</small>
                </Link>
              );
            })}
            {query.length >= 2 && results.isPending && (
              <p className="search-state" role="status">
                <LoaderCircle className="animate-spin" /> Searching…
              </p>
            )}
            {results.isError && (
              <p className="search-state" role="alert">
                Search is unavailable. Please try again.
              </p>
            )}
            {results.data && results.data.length > 0 && <h3>Records</h3>}
            {results.data?.map((result) => {
              const target = resultTarget(result);
              return (
                <Link
                  key={`${result.type}-${result.id}`}
                  to={target.to}
                  search={{ ...search, ...target.extra }}
                  onClick={close}
                  className="search-result"
                >
                  <strong>{result.title}</strong>
                  <small>
                    {resultLabel[result.type]} · {result.detail}
                  </small>
                </Link>
              );
            })}
            {nothing && <p className="search-state">Nothing matches “{text.trim()}”.</p>}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The member's private notification list with read state and per-topic preferences. */
export function NotificationCentre({ organisationId, preferences }: { organisationId: string; preferences: unknown }) {
  const { data, isPending, isError, refetch } = useQuery(notificationsOptions);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const mark = useServerFn(markNotificationsRead);
  const save = useServerFn(savePreferences);
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  const [choices, setChoices] = useState(() => readNotificationPreferences(preferences));
  const unread = data?.unread ?? 0;
  async function read(ids?: string[]) {
    try {
      await mark({ data: ids ? { ids } : {} });
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
    } catch {
      toast.error("Notifications could not be updated");
    }
  }
  async function toggle(kind: (typeof notificationKinds)[number], value: boolean) {
    const previous = choices;
    const next = { ...choices, [kind]: value };
    setChoices(next);
    try {
      await save({ data: { notifications: next } });
      await queryClient.invalidateQueries({ queryKey: ["identity"] });
    } catch {
      setChoices(previous);
      toast.error("Your notification preferences could not be saved");
    }
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="bell-button"
          title="Notifications"
          aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        >
          <Bell />
          {unread > 0 && <span className="bell-count">{unread > 9 ? "9+" : unread}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="notification-panel">
        <div className="notification-head">
          <h2>{settings ? "Notification preferences" : "Notifications"}</h2>
          <div>
            {!settings && unread > 0 && (
              <Button size="sm" variant="ghost" onClick={() => void read()}>
                <Check />
                Mark all read
              </Button>
            )}
            <Button
              size="icon"
              variant="ghost"
              aria-label={settings ? "Back to notifications" : "Notification preferences"}
              title={settings ? "Back to notifications" : "Notification preferences"}
              onClick={() => setSettings(!settings)}
            >
              {settings ? <Bell /> : <Settings2 />}
            </Button>
          </div>
        </div>
        {settings ? (
          <div className="notification-settings">
            {notificationKinds.map((kind) => (
              <label key={kind}>
                <span>
                  <strong>{notificationLabels[kind].title}</strong>
                  <small>{notificationLabels[kind].detail}</small>
                </span>
                <Switch
                  checked={choices[kind]}
                  onCheckedChange={(value) => void toggle(kind, value)}
                  aria-label={`${notificationLabels[kind].title} notifications`}
                />
              </label>
            ))}
            <p>These are in-app notifications only. Email notifications are not sent yet.</p>
          </div>
        ) : isPending ? (
          <p className="search-state" role="status">
            <LoaderCircle className="animate-spin" /> Loading…
          </p>
        ) : isError ? (
          <div className="search-state">
            <p role="alert">Notifications could not be loaded.</p>
            <Button size="sm" variant="outline" onClick={() => refetch()}>
              Try again
            </Button>
          </div>
        ) : !data.items.length ? (
          <p className="search-state">You have no notifications yet.</p>
        ) : (
          <ul className="notification-list">
            {data.items.map((item) => (
              <li key={item.id} className={item.read_at ? "" : "unread"}>
                <button
                  type="button"
                  onClick={async () => {
                    if (!item.read_at) void read([item.id]);
                    setOpen(false);
                    const to = pages.find((page) => page.to === item.link)?.to;
                    if (to) await navigate({ to, search: { org: item.organisation_id ?? organisationId } });
                  }}
                >
                  <strong>{item.title}</strong>
                  {item.body && <span>{item.body}</span>}
                  <time>
                    {new Date(item.created_at).toLocaleString("en-GB", {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

const guides = [
  {
    title: "Getting started",
    steps: [
      "Create your organisation from the organisation menu at the top of the page.",
      "Complete your organisation details under Organisation KYC.",
      "Open the App Library and add the applications you want to use.",
      "Follow the setup checklist on your dashboard until every step is ticked.",
    ],
  },
  {
    title: "Adding and removing applications",
    steps: [
      "Open the App Library from the sidebar.",
      "An owner or application manager chooses Activate & add to switch an application on for the organisation.",
      "Other members choose Add to workspace, or Request activation if it is not switched on yet.",
      "Remove takes an application off your own dashboard only. Deactivate blocks it for everyone and keeps all records.",
    ],
  },
  {
    title: "Inviting your team",
    steps: [
      "Open Team & access and choose Invite member.",
      "Enter their email address and pick a role.",
      "Copy the invitation link and send it to them. They must sign in with the invited email address.",
      "Invitations expire after 7 days. Email delivery of invitations is not switched on yet.",
    ],
  },
  {
    title: "Sending an invoice and recording its payment",
    steps: [
      "Open Books and add a customer.",
      "Choose New invoice, pick the customer, add lines and save.",
      "Post the invoice when it is final. A posted invoice cannot be edited, only reversed.",
      "When the customer pays, open the invoice and record the payment against it.",
    ],
  },
  {
    title: "Bills, banking and reports",
    steps: [
      "Record supplier bills under Purchases and pay them when they fall due.",
      "Under Banking, import a bank statement file and match each line to a Books entry before reconciling.",
      "Reports show profit and loss, the balance sheet, cash flow and who owes what, from posted entries only.",
    ],
  },
] as const;

/** Guides and a way to reach the Vermaak support team. */
export function HelpMenu({ organisationId }: { organisationId: string }) {
  const [dialog, setDialog] = useState<"guides" | "support" | null>(null);
  const [requestsOpen, setRequestsOpen] = useState(false);
  const [form, setForm] = useState({ category: "question", subject: "", message: "" });
  const [busy, setBusy] = useState(false);
  const fe = useFormErrors();
  const send = useServerFn(createSupportRequest);
  const queryClient = useQueryClient();
  const sent = useQuery({ ...supportOptions, enabled: dialog === "support" });
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = fe.check(supportSchema, { ...form, ...(organisationId ? { organisationId } : {}) });
    if (!parsed) return;
    setBusy(true);
    try {
      await send({ data: parsed });
      await queryClient.invalidateQueries({ queryKey: ["support"] });
      setForm({ category: "question", subject: "", message: "" });
      toast.success("Your message was sent to Vermaak support");
    } catch (cause) {
      fe.fail(cause, "Your message could not be sent.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" title="Help" aria-label="Help">
            <CircleHelp />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setDialog("guides")}>
            <BookOpenText />
            Guides
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              fe.clear();
              setDialog("support");
            }}
          >
            <LifeBuoy />
            Contact support
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setRequestsOpen(true)}>
            <LifeBuoy />
            My requests and replies
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <MyRequests open={requestsOpen} onClose={() => setRequestsOpen(false)} />
      <Dialog open={dialog !== null} onOpenChange={(value) => !value && setDialog(null)}>
        <DialogContent className="help-dialog">
          <DialogTitle>{dialog === "support" ? "Contact support" : "Guides"}</DialogTitle>
          <DialogDescription>
            {dialog === "support"
              ? "Tell the Vermaak team what you need. Your message is saved with your account."
              : "Short step-by-step guides for everyday work."}
          </DialogDescription>
          {dialog === "guides" && (
            <Accordion type="single" collapsible defaultValue={guides[0].title}>
              {guides.map((guide) => (
                <AccordionItem key={guide.title} value={guide.title}>
                  <AccordionTrigger>{guide.title}</AccordionTrigger>
                  <AccordionContent>
                    <ol className="guide-steps">
                      {guide.steps.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ol>
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          )}
          {dialog === "support" && (
            <>
              <form className="platform-form" onSubmit={submit} noValidate>
                <label>
                  What is this about?
                  <select
                    {...fe.field("category")}
                    value={form.category}
                    onChange={(event) => setForm({ ...form, category: event.target.value })}
                  >
                    {supportCategories.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  {fe.error("category")}
                </label>
                <label>
                  Subject
                  <Input
                    {...fe.field("subject")}
                    value={form.subject}
                    maxLength={160}
                    onChange={(event) => setForm({ ...form, subject: event.target.value })}
                  />
                  {fe.error("subject")}
                </label>
                <label>
                  Message
                  <Textarea
                    {...fe.field("message")}
                    rows={5}
                    value={form.message}
                    maxLength={4000}
                    onChange={(event) => setForm({ ...form, message: event.target.value })}
                  />
                  {fe.error("message")}
                </label>
                {fe.summary}
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setDialog(null)}>
                    Close
                  </Button>
                  <Button type="submit" disabled={busy}>
                    {busy ? <LoaderCircle className="animate-spin" /> : null}
                    Send message
                  </Button>
                </div>
              </form>
              <div className="support-history">
                <h3>Your messages</h3>
                {sent.isPending ? (
                  <p role="status">Loading…</p>
                ) : sent.isError ? (
                  <p role="alert">Your earlier messages could not be loaded.</p>
                ) : !sent.data.length ? (
                  <p>You have not sent any messages yet.</p>
                ) : (
                  <ul>
                    {sent.data.map((item) => (
                      <li key={item.id}>
                        <strong>{item.subject}</strong>
                        <small>
                          {new Date(item.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                          {" · "}
                          {item.status === "received" ? "Received" : item.status === "in_progress" ? "In progress" : "Resolved"}
                        </small>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
