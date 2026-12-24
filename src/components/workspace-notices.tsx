import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Eye, LoaderCircle, Megaphone, ShieldAlert, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { decideSupportAccess, logSystemEvent, replySupportRequest } from "@/lib/admin.functions";
import { myRequestsOptions, noticesOptions, staffStatusOptions } from "@/lib/admin.queries";
import { kycLabels, supportReplySchema, ticketStatusLabels } from "@/lib/admin";
import { rowsOf, text, type Row } from "@/lib/books-advanced";
import { useFormErrors } from "@/hooks/use-form-errors";
import { PostingConfirm } from "./posting-confirm";

const when = (value: string) => (value ? new Date(value).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "");

/** Announcements, suspension, and the banner shown while Vermaak support can view the organisation's records. */
export function WorkspaceNotices({ organisationId }: { organisationId: string }) {
  const notices = useQuery(noticesOptions(organisationId));
  const staff = useQuery(staffStatusOptions);
  const decide = useServerFn(decideSupportAccess);
  const log = useServerFn(logSystemEvent);
  const client = useQueryClient();
  const [pending, setPending] = useState<{ grant: Row; approve: boolean } | null>(null);
  const [hours, setHours] = useState("4");
  const [busy, setBusy] = useState(false);
  // Screen errors are reported to the operations team with the page address only, never form contents.
  useEffect(() => {
    let sent = 0;
    const report = (message: string) => {
      if (sent >= 3) return;
      sent += 1;
      void log({ data: { kind: "client_error", ...(organisationId ? { organisationId } : {}), message: message.slice(0, 300), where: window.location.pathname.slice(0, 200) } }).catch(() => undefined);
    };
    const onError = (event: ErrorEvent) => report(event.message || "Screen error");
    const onRejection = (event: PromiseRejectionEvent) => report(event.reason instanceof Error ? event.reason.message : "Unhandled error");
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, [organisationId, log]);
  const data = notices.data;
  const suspended = Array.isArray(data?.["suspended"]) ? (data["suspended"].filter((item) => typeof item === "string") as string[]) : [];
  const access = rowsOf(data, "supportAccess");
  const isOwner = data?.["isOwner"] === true;
  async function confirm() {
    if (!pending) return;
    setBusy(true);
    try {
      await decide({ data: { grantId: text(pending.grant, "id"), approve: pending.approve, hours: Number(hours) || 4 } });
      await client.invalidateQueries({ queryKey: ["notices"] });
      toast.success(pending.approve ? "Access approved" : text(pending.grant, "status") === "approved" ? "Access ended" : "Request declined");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "This could not be saved");
    } finally {
      setBusy(false);
      setPending(null);
    }
  }
  return (
    <div className="workspace-notices">
      {staff.data?.staff && (
        <div className="notice notice-staff">
          <ShieldAlert />
          <span>You are Vermaak staff.</span>
          <Button variant="link" asChild>
            <Link to="/admin">Open the operations area</Link>
          </Button>
        </div>
      )}
      {data?.["deactivated"] === true && (
        <div className="notice notice-warn" role="alert">
          <ShieldAlert />
          <span>Your access has been deactivated by Vermaak. Contact support from the Help menu if you think this is a mistake.</span>
        </div>
      )}
      {suspended.map((name) => (
        <div className="notice notice-warn" role="alert" key={name}>
          <ShieldAlert />
          <span>
            <strong>{name}</strong> is suspended by Vermaak. Nothing has been deleted, but it cannot be opened until it is reactivated. Contact support from the Help menu.
          </span>
        </div>
      ))}
      {rowsOf(data, "announcements").map((item) => (
        <div className={`notice ${text(item, "kind") === "maintenance" ? "notice-warn" : ""}`} key={text(item, "id")}>
          {text(item, "kind") === "maintenance" ? <Wrench /> : <Megaphone />}
          <span>
            <strong>{text(item, "title")}</strong> {text(item, "body")}
          </span>
        </div>
      ))}
      {access.map((grant) =>
        text(grant, "status") === "approved" ? (
          <div className="notice notice-warn" role="status" key={text(grant, "id")}>
            <Eye />
            <span>
              Vermaak support ({text(grant, "staffName") || "a staff member"}) can view this organisation’s records, read-only, until {when(text(grant, "expiresAt"))}. They cannot change anything.
            </span>
            {isOwner && (
              <Button variant="outline" size="sm" onClick={() => setPending({ grant, approve: false })}>
                End access now
              </Button>
            )}
          </div>
        ) : (
          <div className="notice" key={text(grant, "id")}>
            <Eye />
            <span>
              Vermaak support ({text(grant, "staffName") || "a staff member"}) asks to view this organisation’s records, read-only: “{text(grant, "reason")}”
            </span>
            <label className="notice-hours">
              <span className="sr-only">Hours of access</span>
              <select aria-label="Hours of access" value={hours} onChange={(event) => setHours(event.target.value)}>
                {["1", "4", "24", "72"].map((value) => (
                  <option key={value} value={value}>
                    {value} {value === "1" ? "hour" : "hours"}
                  </option>
                ))}
              </select>
            </label>
            <Button size="sm" onClick={() => setPending({ grant, approve: true })}>
              Approve
            </Button>
            <Button variant="outline" size="sm" onClick={() => setPending({ grant, approve: false })}>
              Decline
            </Button>
          </div>
        ),
      )}
      {pending && (
        <PostingConfirm
          open
          title={pending.approve ? "Let Vermaak support view your records?" : text(pending.grant, "status") === "approved" ? "End support access now?" : "Decline this request?"}
          description={pending.approve ? "Read-only: they can see invoices, bills and balances but cannot change anything. Access ends by itself and you can end it sooner. Every look is recorded." : "Vermaak support will no longer be able to view your records."}
          rows={[{ label: "Staff member", value: text(pending.grant, "staffName") || "Vermaak support" }, { label: "Reason", value: text(pending.grant, "reason") }, ...(pending.approve ? [{ label: "Access for", value: `${hours} ${hours === "1" ? "hour" : "hours"}` }] : [])]}
          confirmLabel={pending.approve ? "Approve access" : text(pending.grant, "status") === "approved" ? "End access" : "Decline"}
          busy={busy}
          onConfirm={() => void confirm()}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}

/** Shown on the KYC page: what Vermaak decided, kept apart from the organisation's own declaration. */
export function KycReviewStatus({ organisationId }: { organisationId: string }) {
  const notices = useQuery(noticesOptions(organisationId));
  const review = notices.data?.["kycReview"] as Row | null | undefined;
  if (!review) return <p className="section-note">Vermaak has not reviewed these details yet. “Self-declared” means they were provided by your organisation only.</p>;
  return (
    <div className="notice">
      <ShieldAlert />
      <span>
        <strong>{kycLabels[text(review, "decision")]}</strong> on {when(text(review, "at"))}.{text(review, "notes") ? ` ${text(review, "notes")}` : ""}
      </span>
    </div>
  );
}

/** A member's own support requests with Vermaak's replies. */
export function MyRequests({ open, onClose }: { open: boolean; onClose: () => void }) {
  const list = useQuery({ ...myRequestsOptions, enabled: open });
  const reply = useServerFn(replySupportRequest);
  const client = useQueryClient();
  const fe = useFormErrors();
  const [active, setActive] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const rows = rowsOf(list.data);
  const current = rows.find((row) => text(row, "id") === active);
  async function send(event: React.FormEvent) {
    event.preventDefault();
    const valid = fe.check(supportReplySchema, { requestId: active, body });
    if (!valid) return;
    setBusy(true);
    try {
      await reply({ data: valid });
      setBody("");
      await client.invalidateQueries({ queryKey: ["support"] });
      toast.success("Message sent");
    } catch (cause) {
      fe.fail(cause, "Your message could not be sent");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="help-dialog max-h-[92vh] overflow-y-auto">
        <DialogTitle>{current ? text(current, "subject") : "My support requests"}</DialogTitle>
        <DialogDescription>{current ? `${ticketStatusLabels[text(current, "status")] ?? ""} · sent ${when(text(current, "createdAt"))}` : "Messages you sent to Vermaak support, and the replies."}</DialogDescription>
        {list.isPending ? (
          <p role="status">
            <LoaderCircle className="animate-spin" /> Loading…
          </p>
        ) : list.isError ? (
          <p role="alert">{list.error.message}</p>
        ) : current ? (
          <>
            <ul className="thread">
              <li>
                <small>You</small>
                <p>{text(current, "message")}</p>
              </li>
              {rowsOf(current, "messages").map((message) => (
                <li key={text(message, "id")} className={message["fromStaff"] === true ? "from-staff" : ""}>
                  <small>
                    {message["fromStaff"] === true ? "Vermaak support" : "You"} · {when(text(message, "at"))}
                  </small>
                  <p>{text(message, "body")}</p>
                </li>
              ))}
            </ul>
            {text(current, "status") !== "closed" && (
              <form className="platform-form" noValidate onSubmit={send}>
                <label>
                  Reply
                  <Textarea aria-label="Reply" rows={3} maxLength={4000} {...fe.field("body")} value={body} onChange={(event) => setBody(event.target.value)} />
                  {fe.error("body")}
                </label>
                {fe.summary}
                <div className="form-actions">
                  <Button type="button" variant="outline" onClick={() => setActive("")}>
                    Back to all requests
                  </Button>
                  <Button type="submit" disabled={busy}>
                    {busy ? <LoaderCircle className="animate-spin" /> : null}Send
                  </Button>
                </div>
              </form>
            )}
          </>
        ) : rows.length ? (
          <ul className="request-list">
            {rows.map((row) => (
              <li key={text(row, "id")}>
                <Button variant="ghost" onClick={() => setActive(text(row, "id"))}>
                  <span>
                    <strong>{text(row, "subject")}</strong>
                    <small>
                      {ticketStatusLabels[text(row, "status")] ?? ""} · {when(text(row, "createdAt"))} · {rowsOf(row, "messages").length} {rowsOf(row, "messages").length === 1 ? "reply" : "replies"}
                    </small>
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="section-note">You have not sent any requests yet. Use “Contact support” in the Help menu.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
