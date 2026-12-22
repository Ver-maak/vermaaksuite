import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowRight, CircleCheck, CircleDashed, ImagePlus, LoaderCircle, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { businessSchema, setupSteps } from "@/lib/books-daily";
import { saveBooksBusiness } from "@/lib/books-daily.functions";
import { useFormErrors } from "@/hooks/use-form-errors";

type Settings = { business_name: string; business_address: string; business_phone: string; business_email: string; business_tin: string; payment_instructions: string; logo_data: string };

/** Shrinks a chosen image so it is small enough to store and to print sharply on an invoice. */
async function readLogo(file: File) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Choose a PNG or JPEG image.");
  if (file.size > 8_000_000) throw new Error("This image is larger than 8 MB. Choose a smaller one.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 480 / image.naturalWidth, 240 / image.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This image could not be read.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = canvas.toDataURL("image/png");
    if (png.length <= 280_000) return png;
    context.globalCompositeOperation = "destination-over";
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    const jpeg = canvas.toDataURL("image/jpeg", 0.85);
    if (jpeg.length > 280_000) throw new Error("This logo is too detailed. Choose a simpler image.");
    return jpeg;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Business details and logo printed on invoices and receipts. */
export function BusinessDetails({ scope, settings, fallbackName, canManage, onSaved }: { scope: { organisationId: string; legalEntityId: string }; settings: Settings; fallbackName: string; canManage: boolean; onSaved: () => Promise<unknown> }) {
  const fe = useFormErrors();
  const save = useServerFn(saveBooksBusiness);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    businessName: settings.business_name || fallbackName,
    businessAddress: settings.business_address,
    businessPhone: settings.business_phone,
    businessEmail: settings.business_email,
    businessTin: settings.business_tin,
    paymentInstructions: settings.payment_instructions,
    logoData: settings.logo_data,
  });
  const set = (changes: Partial<typeof form>) => setForm((current) => ({ ...current, ...changes }));
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const valid = fe.check(businessSchema, { ...scope, ...form });
    if (!valid) return;
    setBusy(true);
    try {
      await save({ data: valid });
      await onSaved();
      toast.success("Business details saved");
    } catch (cause) {
      fe.fail(cause, "Business details could not be saved.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="platform-form business-form" onSubmit={submit} noValidate>
      <fieldset disabled={!canManage || busy}>
        <div className="logo-field">
          <div className="logo-preview">{form.logoData ? <img src={form.logoData} alt="Your logo" /> : <span>No logo</span>}</div>
          <div>
            <strong>Logo</strong>
            <p>Shown at the top of invoices and receipts. PNG or JPEG.</p>
            <div className="logo-buttons">
              <label className="logo-upload">
                <ImagePlus />
                {form.logoData ? "Change logo" : "Upload logo"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  aria-label="Logo image"
                  onChange={async (event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    try {
                      set({ logoData: await readLogo(file) });
                    } catch (cause) {
                      toast.error(cause instanceof Error ? cause.message : "This image could not be read.");
                    }
                  }}
                />
              </label>
              {form.logoData && (
                <Button type="button" variant="ghost" onClick={() => set({ logoData: "" })}>
                  <Trash2 />
                  Remove
                </Button>
              )}
            </div>
            {fe.error("logoData")}
          </div>
        </div>
        <label>
          Business name
          <Input maxLength={160} {...fe.field("businessName")} value={form.businessName} onChange={(event) => set({ businessName: event.target.value })} />
          {fe.error("businessName")}
        </label>
        <label>
          Address
          <textarea rows={3} maxLength={500} {...fe.field("businessAddress")} value={form.businessAddress} onChange={(event) => set({ businessAddress: event.target.value })} />
          {fe.error("businessAddress")}
        </label>
        <div className="books-form-grid">
          <label>
            Telephone
            <Input type="tel" maxLength={40} {...fe.field("businessPhone")} value={form.businessPhone} onChange={(event) => set({ businessPhone: event.target.value })} />
            {fe.error("businessPhone")}
          </label>
          <label>
            Email
            <Input type="email" maxLength={254} {...fe.field("businessEmail")} value={form.businessEmail} onChange={(event) => set({ businessEmail: event.target.value })} />
            {fe.error("businessEmail")}
          </label>
        </div>
        <label>
          TIN (tax identification number)
          <Input maxLength={80} {...fe.field("businessTin")} value={form.businessTin} onChange={(event) => set({ businessTin: event.target.value })} />
          {fe.error("businessTin")}
        </label>
        <label>
          Payment instructions on invoices
          <textarea rows={4} maxLength={1000} placeholder="Bank name, account name and number, or the mobile money number to pay to" {...fe.field("paymentInstructions")} value={form.paymentInstructions} onChange={(event) => set({ paymentInstructions: event.target.value })} />
          {fe.error("paymentInstructions")}
        </label>
        {fe.summary}
        {canManage ? (
          <div className="form-actions">
            <Button type="submit" disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : null}
              Save business details
            </Button>
          </div>
        ) : (
          <p className="section-note">Changing these details needs Books management permission.</p>
        )}
      </fieldset>
    </form>
  );
}

/** The guided setup card: seven steps, each ticked from real records, each with a button to do it. */
export function SetupGuide({ steps, onGo, onDismiss, canManage }: { steps: ReturnType<typeof setupSteps>; onGo: (key: (typeof steps)[number]["key"]) => void; onDismiss: () => void; canManage: boolean }) {
  const done = steps.filter((step) => step.done).length;
  const next = steps.find((step) => !step.done);
  return (
    <section className="setup-guide" aria-label="Books setup guide">
      <div className="setup-guide-head">
        <div>
          <h2>Get Books ready</h2>
          <p>
            {done} of {steps.length} steps done{next ? ` · Next: ${next.title}` : " · You are all set"}
          </p>
        </div>
        {canManage && (
          <Button variant="ghost" size="icon" aria-label="Hide setup guide" title="Hide setup guide" onClick={onDismiss}>
            <X />
          </Button>
        )}
      </div>
      <Progress value={(done / steps.length) * 100} aria-label="Books setup progress" />
      <ol>
        {steps.map((step) => (
          <li key={step.key} className={step.done ? "done" : ""}>
            {step.done ? <CircleCheck /> : <CircleDashed />}
            <span>
              <strong>{step.title}</strong>
              <small>{step.detail}</small>
            </span>
            <Button variant={step === next ? "default" : "ghost"} size="sm" onClick={() => onGo(step.key)}>
              {step.done ? "Review" : "Start"}
              <ArrowRight />
            </Button>
          </li>
        ))}
      </ol>
    </section>
  );
}
