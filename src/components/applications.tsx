import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowUpRight, Check, Clock, LoaderCircle, Plus } from "lucide-react";
import { applications, isAdded, isReleased, type ApplicationKey } from "@/lib/applications";
import { addDashboardApp, removeDashboardApp } from "@/lib/apps.functions";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type Row = { organisation_id: string; app_key: string; position: number };
/** Adds or removes an application on the signed-in member's own dashboard. */
export function useDashboardApps(organisationId: string) {
  const add = useServerFn(addDashboardApp);
  const remove = useServerFn(removeDashboardApp);
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  async function change(app: ApplicationKey, name: string, adding: boolean) {
    setBusy(true);
    try {
      await (adding ? add : remove)({ data: { organisationId, app } });
      await queryClient.invalidateQueries({ queryKey: ["identity"] });
      toast.success(
        adding ? `${name} added to your workspace` : `${name} removed from your workspace`,
      );
      return true;
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Unable to update your applications");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, change };
}

export function Applications({
  organisationId,
  organisationName,
  added,
}: {
  organisationId?: string;
  organisationName?: string;
  added: readonly Row[];
}) {
  const [selected, setSelected] = useState<(typeof applications)[number] | null>(null);
  const { busy, change } = useDashboardApps(organisationId ?? "");
  const search = organisationId ? { org: organisationId } : {};
  const selectedAdded = Boolean(
    selected && organisationId && isAdded(added, organisationId, selected.key),
  );
  return (
    <>
      <div className="application-directory">
        {applications.map((application) => {
          const { key, name, detail, icon: Icon, category } = application;
          const released = isReleased(application);
          const mine = Boolean(organisationId && isAdded(added, organisationId, key));
          return (
            <article className="application-entry" key={key}>
              <div className="app-tile-icon">
                <Icon />
              </div>
              <span className="status-tag">
                {mine ? <Check size={12} /> : released ? <Plus size={12} /> : <Clock size={12} />}
                {mine ? "In your workspace" : released ? "Available" : "Coming soon"}
              </span>
              <small>{category}</small>
              <h2>{name}</h2>
              <p>{detail}</p>
              <div className="application-actions">
                {released && mine ? (
                  <>
                    <Button asChild size="sm">
                      <Link to={application.path} search={search}>
                        Open {name}
                        <ArrowUpRight />
                      </Link>
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setSelected(application)}>
                      Remove
                    </Button>
                  </>
                ) : released ? (
                  <Button size="sm" onClick={() => setSelected(application)}>
                    <Plus />
                    Add to workspace
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => setSelected(application)}>
                    <Clock />
                    Coming soon
                  </Button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      <AlertDialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setSelected(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {!selected
                ? ""
                : !isReleased(selected)
                  ? `${selected.name} is coming soon`
                  : selectedAdded
                    ? `Remove ${selected.name} from your workspace?`
                    : `Add ${selected.name} to your workspace?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {!selected
                ? ""
                : !isReleased(selected)
                  ? `${selected.name} is not available yet, so it cannot be added. It will appear here as soon as it is ready.`
                  : !organisationId
                    ? "Create an organisation first, then add applications to your workspace."
                    : selectedAdded
                      ? `${selected.name} will no longer appear on your dashboard. Nothing is deleted and other members are not affected.`
                      : `${selected.name} will appear on your dashboard, sidebar and launcher for ${organisationName ?? "this organisation"}.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>
              {selected && isReleased(selected) && organisationId ? "Cancel" : "Close"}
            </AlertDialogCancel>
            {selected && isReleased(selected) && organisationId && (
              <Button
                disabled={busy}
                variant={selectedAdded ? "destructive" : "default"}
                onClick={async () => {
                  if (await change(selected.key, selected.name, !selectedAdded)) setSelected(null);
                }}
              >
                {busy ? <LoaderCircle className="animate-spin" /> : null}
                {selectedAdded ? "Remove" : "OK, add it"}
              </Button>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Shown when a member opens an application they have not added yet. */
export function AddApplicationPage({
  appKey,
  organisationId,
  organisationName,
}: {
  appKey: ApplicationKey;
  organisationId: string;
  organisationName: string;
}) {
  const application = applications.find((item) => item.key === appKey);
  const { busy, change } = useDashboardApps(organisationId);
  if (!application) return null;
  const Icon = application.icon;
  return (
    <section className="add-app-page">
      <div className="app-tile-icon">
        <Icon />
      </div>
      <h2>Add {application.name} to your workspace</h2>
      <p>
        {application.detail}. {application.name} is not on your dashboard for {organisationName}{" "}
        yet. Add it to open it from your sidebar and launcher.
      </p>
      <Button disabled={busy} onClick={() => void change(application.key, application.name, true)}>
        {busy ? <LoaderCircle className="animate-spin" /> : <Plus />}
        Add {application.name} to my workspace
      </Button>
    </section>
  );
}
