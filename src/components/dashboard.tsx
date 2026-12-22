import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Building2,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Clock,
  Eye,
  EyeOff,
  FilePlus2,
  GitBranch,
  HandCoins,
  Layers3,
  LoaderCircle,
  Plus,
  ReceiptText,
  Settings2,
  UserPlus,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { moveItem, type ReleasedApplication } from "@/lib/applications";
import { reorderDashboardApps } from "@/lib/apps.functions";
import { savePreferences } from "@/lib/home.functions";
import { dashboardOptions } from "@/lib/home.queries";
import {
  attentionItems,
  checklistLabels,
  readLayout,
  widgetLabels,
  type DashboardLayout,
  type WidgetKey,
} from "@/lib/home";

type Counts = { entities: number; branches: number; departments: number; members: number };
const money = (currency: string) => (value: number) =>
  new Intl.NumberFormat("en-UG", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "UGX" ? 0 : 2,
  }).format(value);
const actions: Record<string, string> = {
  insert: "created",
  update: "updated",
  activate: "activated",
  deactivate: "deactivated",
};
const activityName = (record: string) => {
  const text = record.startsWith("application_")
    ? `${record.slice(12)} application`
    : record.replaceAll("_", " ").replace(/ies$/, "y").replace(/([^s])s$/, "$1");
  return text.replace(/^./, (letter) => letter.toUpperCase());
};
const attentionLink = {
  sales: { to: "/books", extra: { section: "sales" } },
  purchases: { to: "/books", extra: { section: "purchases" } },
  banking: { to: "/books", extra: { section: "banking" } },
  applications: { to: "/applications", extra: {} },
  team: { to: "/team", extra: {} },
} as const;

/** The signed-in member's home: their apps, shortcuts, what needs attention and how the business stands. */
export function Dashboard({
  organisationId,
  organisationName,
  currency,
  apps,
  counts,
  savedLayout,
}: {
  organisationId: string;
  organisationName: string;
  currency: string;
  apps: ReleasedApplication[];
  counts: Counts | undefined;
  savedLayout: unknown;
}) {
  const dashboard = useQuery(dashboardOptions(organisationId));
  const queryClient = useQueryClient();
  const save = useServerFn(savePreferences);
  const reorder = useServerFn(reorderDashboardApps);
  const [layout, setLayout] = useState<DashboardLayout>(() => readLayout(savedLayout));
  const [editing, setEditing] = useState(false);
  const [order, setOrder] = useState<string[] | null>(null);
  const search = { org: organisationId };
  const data = dashboard.data;
  const sortedApps = order
    ? order.flatMap((key) => apps.filter((app) => app.key === key))
    : apps;

  async function changeLayout(next: DashboardLayout) {
    const previous = layout;
    setLayout(next);
    try {
      await save({ data: { dashboardLayout: next } });
      await queryClient.invalidateQueries({ queryKey: ["identity"] });
    } catch {
      setLayout(previous);
      toast.error("Your dashboard layout could not be saved");
    }
  }
  async function moveApp(index: number, step: -1 | 1) {
    const next = moveItem(sortedApps, index, step).map((app) => app.key);
    setOrder(next);
    try {
      await reorder({ data: { organisationId, apps: next } });
      await queryClient.invalidateQueries({ queryKey: ["identity"] });
    } catch {
      setOrder(null);
      toast.error("The order of your applications could not be saved");
    }
  }
  const available = (key: WidgetKey) =>
    key === "money" ? Boolean(data?.books) : key === "structure" ? Boolean(counts) : true;
  const visible = layout.order.filter((key) => available(key) && !layout.hidden.includes(key));
  const hidden = layout.order.filter((key) => available(key) && layout.hidden.includes(key));
  const format = money(data?.money[0]?.currency ?? currency);
  const attention = data ? attentionItems(data.attention, format) : [];
  const doneCount = data?.checklist.filter((item) => item.done).length ?? 0;

  function body(key: WidgetKey) {
    if (key === "apps")
      return sortedApps.length ? (
        <div className="your-apps">
          {sortedApps.map(({ key: app, name, icon: Icon, detail, path }, index) => (
            <div className="app-tile-wrap" key={app}>
              <Link to={path} search={search} className="app-tile">
                <span className="app-tile-icon">
                  <Icon />
                </span>
                <strong>{name}</strong>
                <small>{detail}</small>
                <em>Open</em>
              </Link>
              {editing && sortedApps.length > 1 && (
                <div className="tile-order">
                  <Button
                    size="icon"
                    variant="ghost"
                    disabled={index === 0}
                    aria-label={`Move ${name} earlier`}
                    onClick={() => void moveApp(index, -1)}
                  >
                    <ArrowLeft />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    disabled={index === sortedApps.length - 1}
                    aria-label={`Move ${name} later`}
                    onClick={() => void moveApp(index, 1)}
                  >
                    <ArrowRight />
                  </Button>
                </div>
              )}
            </div>
          ))}
          <Link to="/applications" search={search} className="app-tile app-tile-add">
            <span className="app-tile-icon">
              <Plus />
            </span>
            <strong>Add an app</strong>
            <small>Browse the App Library</small>
          </Link>
        </div>
      ) : (
        <div className="widget-empty">
          <p>You have not added any applications yet.</p>
          <Button asChild size="sm">
            <Link to="/applications" search={search}>
              <Plus />
              Browse the App Library
            </Link>
          </Button>
        </div>
      );
    if (key === "structure")
      return counts ? (
        <div className="stat-grid">
          {[
            { label: "Legal entities", count: counts.entities, icon: Building2 },
            { label: "Branches", count: counts.branches, icon: GitBranch },
            { label: "Departments", count: counts.departments, icon: Layers3 },
            { label: "Members", count: counts.members, icon: Users },
          ].map(({ label, count, icon: Icon }) => (
            <div className="stat-card" key={label}>
              <div className="stat-card-top">
                {label}
                <Icon />
              </div>
              <strong>{count}</strong>
            </div>
          ))}
        </div>
      ) : null;
    if (dashboard.isPending)
      return (
        <div className="widget-empty" role="status">
          <LoaderCircle className="animate-spin" />
          <p>Loading…</p>
        </div>
      );
    if (dashboard.isError || !data)
      return (
        <div className="widget-empty">
          <p role="alert">This part of your dashboard could not be loaded.</p>
          <Button size="sm" variant="outline" onClick={() => dashboard.refetch()}>
            Try again
          </Button>
        </div>
      );
    if (key === "quick") {
      const items = [
        data.booksManage && { label: "New invoice", icon: FilePlus2, to: "/books" as const, extra: { section: "sales", record: "new" } },
        data.booksPost && { label: "Record payment", icon: HandCoins, to: "/books" as const, extra: { section: "sales", tab: "invoices" } },
        data.booksManage && { label: "New bill", icon: ReceiptText, to: "/books" as const, extra: { section: "purchases", record: "new" } },
        data.canInvite && { label: "Invite member", icon: UserPlus, to: "/team" as const, extra: {} },
      ].filter((item) => item !== false);
      return items.length ? (
        <div className="quick-actions">
          {items.map(({ label, icon: Icon, to, extra }) => (
            <Link key={label} to={to} search={{ ...search, ...extra }} className="quick-action">
              <Icon />
              {label}
            </Link>
          ))}
        </div>
      ) : (
        <div className="widget-empty">
          <p>Shortcuts appear here once you have added an application you can work in.</p>
        </div>
      );
    }
    if (key === "attention")
      return attention.length ? (
        <ul className="attention-list">
          {attention.map((item) => {
            const link = attentionLink[item.section];
            return (
              <li key={item.key}>
                <Link to={link.to} search={{ ...search, ...link.extra }}>
                  <CircleAlert />
                  <span>
                    <strong>{item.label}</strong>
                    <small>{item.detail}</small>
                  </span>
                  <ArrowRight />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="widget-empty">
          <CircleCheck />
          <p>Nothing needs your attention right now.</p>
        </div>
      );
    if (key === "money")
      return data.money.length ? (
        <>
          {data.money.map((row) => {
            const show = money(row.currency);
            return (
              <div className="money-grid" key={row.currency}>
                {[
                  { label: "Cash and bank", value: row.cash, note: "Balance today" },
                  { label: "Owed to us", value: row.receivables, note: "Unpaid customer invoices" },
                  { label: "We owe", value: row.payables, note: "Unpaid supplier bills" },
                  { label: "Profit this month", value: row.profit, note: "Income less costs so far" },
                ].map((item) => (
                  <div className="money-card" key={item.label}>
                    <span>{item.label}</span>
                    <strong className={item.value < 0 ? "negative" : ""}>{show(item.value)}</strong>
                    <small>{item.note}</small>
                  </div>
                ))}
              </div>
            );
          })}
          <p className="widget-note">From posted Books entries up to {data.today}.</p>
        </>
      ) : (
        <div className="widget-empty">
          <p>Set up Books to see your cash, what you are owed and this month's profit.</p>
          <Button asChild size="sm" variant="outline">
            <Link to="/books" search={search}>
              Set up Books
            </Link>
          </Button>
        </div>
      );
    if (key === "checklist")
      return (
        <>
          <div className="checklist-progress">
            <Progress value={(doneCount / Math.max(data.checklist.length, 1)) * 100} aria-label="Setup progress" />
            <span>
              {doneCount} of {data.checklist.length} done
            </span>
          </div>
          <div className="checklist">
            {data.checklist.map((item) => {
              const label = checklistLabels[item.key];
              if (!label) return null;
              return (
                <Link
                  key={item.key}
                  to={label.to}
                  search={search}
                  className={`checklist-row ${item.done ? "" : "pending"}`}
                >
                  {item.done ? <CircleCheck /> : <CircleDashed />}
                  <div>
                    <strong>{label.title}</strong>
                    <p>{label.detail}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </>
      );
    return data.activity.length ? (
      <div>
        {data.activity.map((event) => (
          <div className="activity-row" key={`${event.area}-${event.id}`}>
            <span className="activity-icon">
              <Clock size={14} />
            </span>
            <div>
              <strong>
                {event.area === "books"
                  ? event.title
                  : `${activityName(event.title)} ${actions[event.detail] ?? event.detail}`}
              </strong>
              <small>{event.area === "books" ? event.detail || "Books entry" : "Organisation"}</small>
            </div>
            <time>
              {new Date(event.at).toLocaleDateString("en-GB", { month: "short", day: "numeric" })}
            </time>
          </div>
        ))}
      </div>
    ) : (
      <div className="widget-empty">
        <p>No activity you are permitted to see yet.</p>
      </div>
    );
  }

  return (
    <div className="dashboard">
      <section className="workspace-welcome dashboard-welcome">
        <div>
          <span className="eyebrow">YOUR WORKSPACE</span>
          <h2>{organisationName}</h2>
        </div>
        <Button variant={editing ? "default" : "outline"} onClick={() => setEditing(!editing)}>
          <Settings2 />
          {editing ? "Done" : "Customise"}
        </Button>
      </section>
      <div className="dashboard-grid">
        {visible.map((key, index) => (
          <section className={`widget widget-${key}`} key={key} aria-label={widgetLabels[key]}>
            <div className="section-title">
              <h2>{widgetLabels[key]}</h2>
              {editing && (
                <div className="widget-tools">
                  <Button
                    size="icon"
                    variant="ghost"
                    disabled={index === 0}
                    aria-label={`Move ${widgetLabels[key]} up`}
                    onClick={() => {
                      const moved = moveItem(visible, index, -1);
                      void changeLayout({ ...layout, order: [...moved, ...layout.order.filter((item) => !moved.includes(item))] });
                    }}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    disabled={index === visible.length - 1}
                    aria-label={`Move ${widgetLabels[key]} down`}
                    onClick={() => {
                      const moved = moveItem(visible, index, 1);
                      void changeLayout({ ...layout, order: [...moved, ...layout.order.filter((item) => !moved.includes(item))] });
                    }}
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Hide ${widgetLabels[key]}`}
                    onClick={() => void changeLayout({ ...layout, hidden: [...layout.hidden, key] })}
                  >
                    <EyeOff />
                  </Button>
                </div>
              )}
            </div>
            {body(key)}
          </section>
        ))}
      </div>
      {editing && hidden.length > 0 && (
        <section className="widget-hidden" aria-label="Hidden sections">
          <h2>Hidden sections</h2>
          {hidden.map((key) => (
            <Button
              key={key}
              size="sm"
              variant="outline"
              onClick={() => void changeLayout({ ...layout, hidden: layout.hidden.filter((item) => item !== key) })}
            >
              <Eye />
              Show {widgetLabels[key]}
            </Button>
          ))}
        </section>
      )}
      {!visible.length && !editing && (
        <div className="empty-state">
          <p>Every section is hidden. Choose Customise to show them again.</p>
        </div>
      )}
    </div>
  );
}
