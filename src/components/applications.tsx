import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowUpRight, Bell, Check, Clock, LoaderCircle, Plus, Power, Search, ShieldAlert } from "lucide-react";
import {
  appAction,
  applicationCategories,
  applications,
  isReleased,
  type AppState,
  type Application,
  type ApplicationKey,
} from "@/lib/applications";
import {
  activateApp,
  addDashboardApp,
  closeAppRequest,
  deactivateApp,
  removeDashboardApp,
  requestApp,
} from "@/lib/apps.functions";
import { appLibraryOptions } from "@/lib/home.queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type Change = "add" | "remove" | "activate" | "deactivate" | "request";
const done: Record<Change, (name: string) => string> = {
  add: (name) => `${name} added to your workspace`,
  remove: (name) => `${name} removed from your workspace`,
  activate: (name) => `${name} activated and added to your workspace`,
  deactivate: (name) => `${name} deactivated for the organisation`,
  request: (name) => `Request for ${name} sent`,
};
/** Every change a member or application manager can make to an application. */
export function useAppChanges(organisationId: string) {
  const fns = {
    add: useServerFn(addDashboardApp),
    remove: useServerFn(removeDashboardApp),
    activate: useServerFn(activateApp),
    deactivate: useServerFn(deactivateApp),
    request: useServerFn(requestApp),
  };
  const close = useServerFn(closeAppRequest);
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["identity"] }),
      queryClient.invalidateQueries({ queryKey: ["organisation", organisationId] }),
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
    ]);
  async function run(task: () => Promise<unknown>, message: string) {
    setBusy(true);
    try {
      await task();
      await refresh();
      toast.success(message);
      return true;
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Unable to update your applications");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return {
    busy,
    change: (kind: Change, app: ApplicationKey, name: string, released = true) =>
      run(
        () => fns[kind]({ data: { organisationId, app } }),
        kind === "request" && !released
          ? `We will let you know when ${name} is ready`
          : done[kind](name),
      ),
    dismiss: (requestId: string) =>
      run(() => close({ data: { requestId } }), "Request dismissed"),
  };
}

const tag: Record<ReturnType<typeof appAction>, { text: string; icon: typeof Check }> = {
  open: { text: "In your workspace", icon: Check },
  add: { text: "Active · not added", icon: Plus },
  activate: { text: "Not activated", icon: Power },
  request: { text: "Not activated", icon: Power },
  requested: { text: "Requested", icon: Clock },
  "no-permission": { text: "No access", icon: ShieldAlert },
  notify: { text: "Coming soon", icon: Clock },
  "notify-requested": { text: "Coming soon", icon: Clock },
};

export function Applications({
  organisationId,
  organisationName,
}: {
  organisationId?: string;
  organisationName?: string;
}) {
  const library = useQuery({
    ...appLibraryOptions(organisationId ?? ""),
    enabled: Boolean(organisationId),
  });
  const [pending, setPending] = useState<{ app: Application; kind: Change } | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("All");
  const { busy, change, dismiss } = useAppChanges(organisationId ?? "");
  const search = organisationId ? { org: organisationId } : {};
  if (!organisationId)
    return (
      <div className="empty-state">
        <Plus />
        <h3>Create an organisation first</h3>
        <p>Applications are activated for an organisation, then added to your own workspace.</p>
      </div>
    );
  if (library.isPending)
    return (
      <div className="empty-state">
        <LoaderCircle className="animate-spin" />
        <p>Loading the App Library…</p>
      </div>
    );
  if (library.isError)
    return (
      <div className="empty-state">
        <p role="alert">{library.error.message}</p>
        <Button variant="outline" onClick={() => library.refetch()}>
          Try again
        </Button>
      </div>
    );
  const { canManage, requests } = library.data;
  const stateOf = (key: string): AppState =>
    library.data.apps.find((item) => item.key === key) ?? {
      key,
      released: false,
      active: false,
      permitted: false,
      added: false,
      requested: false,
    };
  const text = query.trim().toLowerCase();
  const shown = applications.filter(
    (app) =>
      (category === "All" || app.category === category) &&
      (!text ||
        [app.name, app.detail, app.description, app.category].some((value) =>
          value.toLowerCase().includes(text),
        )),
  );
  return (
    <>
      {canManage && requests.length > 0 && (
        <section className="app-requests" aria-label="Application requests">
          <h2>Requests from your team</h2>
          {requests.map((request) => {
            const app = applications.find((item) => item.key === request.app);
            if (!app) return null;
            return (
              <div className="app-request" key={request.id}>
                <p>
                  <strong>{request.name}</strong> asked for {app.name}
                  <small>
                    {new Date(request.createdAt).toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "short",
                    })}
                  </small>
                </p>
                <div className="application-actions">
                  <Button size="sm" disabled={busy} onClick={() => setPending({ app, kind: "activate" })}>
                    Activate {app.name}
                  </Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => void dismiss(request.id)}>
                    Dismiss
                  </Button>
                </div>
              </div>
            );
          })}
        </section>
      )}
      <div className="library-toolbar">
        <label className="library-search">
          <Search aria-hidden />
          <span className="sr-only">Search applications</span>
          <Input
            type="search"
            placeholder="Search applications…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div className="segment-group" role="group" aria-label="Application categories">
          {["All", ...applicationCategories].map((item) => (
            <Button
              key={item}
              variant="ghost"
              aria-pressed={category === item}
              className={category === item ? "selected" : ""}
              onClick={() => setCategory(item)}
            >
              {item}
            </Button>
          ))}
        </div>
      </div>
      {!shown.length && (
        <div className="empty-state">
          <Search />
          <h3>No applications match</h3>
          <p>Try a different word or category.</p>
        </div>
      )}
      <div className="application-directory">
        {shown.map((application) => {
          const { key, name, icon: Icon, category: group, description } = application;
          const state = stateOf(key);
          const action = appAction(state, canManage);
          const Tag = tag[action].icon;
          return (
            <article className="application-entry" key={key}>
              <div className="app-tile-icon">
                <Icon />
              </div>
              <span className="status-tag">
                <Tag size={12} />
                {tag[action].text}
              </span>
              <small>{group}</small>
              <h2>{name}</h2>
              <p>{description}</p>
              {canManage && state.active && typeof state.members === "number" && (
                <p className="app-usage">
                  Active for the organisation · on {state.members}{" "}
                  {state.members === 1 ? "dashboard" : "dashboards"}
                </p>
              )}
              <div className="application-actions">
                {action === "open" && isReleased(application) && (
                  <>
                    <Button asChild size="sm">
                      <Link to={application.path} search={search}>
                        Open {name}
                        <ArrowUpRight />
                      </Link>
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setPending({ app: application, kind: "remove" })}>
                      Remove
                    </Button>
                  </>
                )}
                {action === "add" && (
                  <Button size="sm" onClick={() => setPending({ app: application, kind: "add" })}>
                    <Plus />
                    Add to workspace
                  </Button>
                )}
                {action === "activate" && (
                  <Button size="sm" onClick={() => setPending({ app: application, kind: "activate" })}>
                    <Power />
                    Activate &amp; add
                  </Button>
                )}
                {action === "request" && (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => void change("request", key, name)}>
                    Request activation
                  </Button>
                )}
                {action === "requested" && <span className="app-note">Waiting for an application manager</span>}
                {action === "no-permission" && (
                  <span className="app-note">Ask your organisation owner for access to {name}</span>
                )}
                {action === "notify" && (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => void change("request", key, name, false)}>
                    <Bell />
                    Notify me
                  </Button>
                )}
                {action === "notify-requested" && (
                  <span className="app-note">
                    <Check size={13} /> Your interest is recorded
                  </span>
                )}
                {canManage && state.active && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() => setPending({ app: application, kind: "deactivate" })}
                  >
                    Deactivate
                  </Button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setPending(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {!pending
                ? ""
                : pending.kind === "add"
                  ? `Add ${pending.app.name} to your workspace?`
                  : pending.kind === "remove"
                    ? `Remove ${pending.app.name} from your workspace?`
                    : pending.kind === "activate"
                      ? `Activate ${pending.app.name} for ${organisationName ?? "this organisation"}?`
                      : `Deactivate ${pending.app.name} for everyone?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {!pending
                ? ""
                : pending.kind === "add"
                  ? `${pending.app.name} will appear on your dashboard, sidebar and launcher for ${organisationName ?? "this organisation"}.`
                  : pending.kind === "remove"
                    ? `${pending.app.name} will no longer appear on your dashboard. Nothing is deleted and other members are not affected.`
                    : pending.kind === "activate"
                      ? `Members with access can then add ${pending.app.name} to their own workspace. It is added to yours straight away.`
                      : `Nobody in ${organisationName ?? "this organisation"} will be able to open ${pending.app.name} until it is activated again. All of its records are kept.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            {pending && (
              <Button
                disabled={busy}
                variant={pending.kind === "remove" || pending.kind === "deactivate" ? "destructive" : "default"}
                onClick={async () => {
                  if (await change(pending.kind, pending.app.key, pending.app.name)) setPending(null);
                }}
              >
                {busy ? <LoaderCircle className="animate-spin" /> : null}
                {pending.kind === "add"
                  ? "OK, add it"
                  : pending.kind === "remove"
                    ? "Remove"
                    : pending.kind === "activate"
                      ? "OK, activate it"
                      : "Deactivate"}
              </Button>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Shown when a member opens an application that is not open for them yet. */
export function AddApplicationPage({
  appKey,
  organisationId,
  organisationName,
  state,
  canManage,
}: {
  appKey: ApplicationKey;
  organisationId: string;
  organisationName: string;
  state: AppState;
  canManage: boolean;
}) {
  const application = applications.find((item) => item.key === appKey);
  const { busy, change } = useAppChanges(organisationId);
  if (!application) return null;
  const Icon = application.icon;
  const { name } = application;
  const action = appAction(state, canManage);
  const spinner = busy ? <LoaderCircle className="animate-spin" /> : null;
  return (
    <section className="add-app-page">
      <div className="app-tile-icon">
        <Icon />
      </div>
      <h2>
        {action === "add"
          ? `Add ${name} to your workspace`
          : action === "activate"
            ? `Activate ${name} for ${organisationName}`
            : action === "no-permission"
              ? `You do not have access to ${name}`
              : `${name} is not activated for ${organisationName}`}
      </h2>
      <p>
        {application.description}{" "}
        {action === "add"
          ? `${name} is not on your dashboard yet. Add it to open it from your sidebar and launcher.`
          : action === "activate"
            ? `Activating makes ${name} available to members with access and adds it to your workspace.`
            : action === "no-permission"
              ? "Ask your organisation owner to give your role access."
              : action === "requested"
                ? "Your request has been sent to the people who manage applications."
                : "Ask the people who manage applications to activate it."}
      </p>
      {action === "add" && (
        <Button disabled={busy} onClick={() => void change("add", appKey, name)}>
          {spinner ?? <Plus />}
          Add {name} to my workspace
        </Button>
      )}
      {action === "activate" && (
        <Button disabled={busy} onClick={() => void change("activate", appKey, name)}>
          {spinner ?? <Power />}
          Activate &amp; add {name}
        </Button>
      )}
      {action === "request" && (
        <Button disabled={busy} onClick={() => void change("request", appKey, name)}>
          {spinner}
          Request activation
        </Button>
      )}
      {action === "requested" && <span className="neutral-tag">Request sent</span>}
    </section>
  );
}
