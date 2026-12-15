"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Copy, FileText, ImageDown, ImageUp, Loader2, QrCode, Smartphone, Trash2, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonClass } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { cn } from "@/components/ui/cn";
import { getBrowserClient } from "@/lib/supabase/client";
import { shrinkImage } from "@/lib/shrink-image";
import { putToSignedUrl } from "@/lib/upload-client";
import { readUpiQrFromUrl, upiPayLink } from "@/lib/upi-qr";
import { TSHIRT_SIZES } from "@/lib/labels";
import { REGISTRATION_ROLES, registrationSchema, UPLOAD_RULES } from "@/lib/validation";
import { requestUploadUrl, submitRegistration } from "./actions";

export interface RegistrationSetup {
  tournament: string;
  prefix: string;
  fee: number;
  /** UPI ID that players copy into their UPI app. Null until the committee sets one. */
  upiId: string | null;
  payeeName: string;
  /** The committee's own QR code image. Shown instead of a generated one. */
  qrUrl: string | null;
}

interface Uploaded {
  path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  preview?: string;
}
type Errors = Record<string, string | undefined>;

const ROLE_NAME: Record<(typeof REGISTRATION_ROLES)[number], string> = { batsman: "Batsman", bowler: "Bowler", all_rounder: "All-rounder" };

/** Simple line drawings: a bat, a ball, and bat with ball. */
function Bat() {
  return (
    <g transform="rotate(40 20 20)">
      <path d="M16 15.5h8v18a3 3 0 0 1-3 3h-2a3 3 0 0 1-3-3z" />
      <path d="M20 15.5V4" strokeWidth="3" />
    </g>
  );
}
function Ball({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} />
      <path d={`M${x - r * 0.22} ${y - r * 0.97}q${-r * 0.5} ${r * 0.97} 0 ${r * 1.94}M${x + r * 0.22} ${y - r * 0.97}q${r * 0.5} ${r * 0.97} 0 ${r * 1.94}`} strokeWidth="1.4" />
    </g>
  );
}
function RoleIcon({ role, className }: { role: (typeof REGISTRATION_ROLES)[number]; className?: string }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {role === "batsman" && <Bat />}
      {role === "bowler" && <Ball x={20} y={20} r={12} />}
      {role === "all_rounder" && (
        <>
          <g transform="translate(-5 -1)"><Bat /></g>
          <Ball x={29.5} y={29} r={6.5} />
        </>
      )}
    </svg>
  );
}

const DRAFT_KEY = "kpl-registration-draft-v2";
const emptyDetails = { full_name: "", flat_number: "", mobile: "", playing_role: "", jersey_name: "", tshirt_size: "", payment_utr: "" };
type Details = typeof emptyDetails;

/**
 * The text of a UPI QR code for the committee's UPI ID, used only when the
 * committee has not uploaded its own QR. It carries no amount or note: UPI apps
 * decline or warn on payments to personal UPI IDs that arrive with those
 * filled in by a website, the same as a website link that opens the app.
 */
export function upiQrText(upiId: string, payeeName: string) {
  const q = new URLSearchParams({ pa: upiId, pn: payeeName, cu: "INR" });
  return `upi://pay?${q.toString().replace(/\+/g, "%20").replace(/%40/g, "@")}`;
}

export function RegistrationForm({ setup }: { setup: RegistrationSetup }) {
  const [token, setToken] = useState("");
  const [d, setD] = useState<Details>(emptyDetails);
  const [photo, setPhoto] = useState<Uploaded | null>(null);
  const [proof, setProof] = useState<Uploaded | null>(null);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{ registration_id: string; submitted_at: string } | null>(null);
  const loaded = useRef(false);

  // Keep an unfinished form in this tab only (sessionStorage is cleared when the
  // tab closes, which matters on shared phones). Players often leave the page
  // to pay in their UPI app and come back.
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- one-time restore from sessionStorage, which the server cannot read */
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY);
      const draft = raw ? JSON.parse(raw) : null;
      setToken(typeof draft?.token === "string" && draft.token.length === 36 ? draft.token : crypto.randomUUID());
      if (draft) {
        setD({ ...emptyDetails, ...draft.details });
        setPhoto(draft.photo ?? null);
        setProof(draft.proof ?? null);
      }
    } catch {
      setToken(crypto.randomUUID());
    }
    loaded.current = true;
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  useEffect(() => {
    if (!loaded.current || !token || done) return;
    const strip = (u: Uploaded | null) => (u ? { ...u, preview: undefined } : null);
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ token, details: d, photo: strip(photo), proof: strip(proof) }));
  }, [token, d, photo, proof, done]);

  const clearError = (k: string) => setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e));
  const set = (k: keyof Details) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setD((s) => ({ ...s, [k]: e.target.value }));
    clearError(k);
  };
  const aria = (k: string) => ({ id: `reg-${k}`, "aria-invalid": Boolean(errors[k]) || undefined, "aria-describedby": errors[k] ? `reg-${k}-error` : undefined });
  const strip = (u: Uploaded) => ({ path: u.path, file_name: u.file_name, mime_type: u.mime_type, size_bytes: u.size_bytes });

  const payload = () => ({
    submission_token: token,
    ...d,
    photo: photo ? strip(photo) : null,
    payment_proof: proof ? strip(proof) : null,
    consent,
  });

  function showErrors(errs: Errors) {
    setErrors(errs);
    const order = ["full_name", "flat_number", "mobile", "playing_role", "jersey_name", "tshirt_size", "photo", "payment_utr", "payment_proof", "consent"];
    const first = order.find((k) => errs[k]);
    if (first) requestAnimationFrame(() => {
      const el = document.getElementById(`reg-${first}`);
      el?.scrollIntoView({ block: "center" });
      el?.focus();
    });
  }

  const payable = Boolean(setup.qrUrl || setup.upiId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!payable) return;
    const check = registrationSchema.safeParse(payload());
    if (!check.success) {
      const errs: Errors = {};
      for (const i of check.error.issues) errs[String(i.path[0])] ??= i.message;
      showErrors(errs);
      return;
    }
    setErrors({});
    setSubmitting(true);
    const res = await submitRegistration(payload());
    setSubmitting(false);
    if (!res.ok) {
      toast.error(res.error);
      if (res.fieldErrors) {
        const errs: Errors = {};
        for (const [k, v] of Object.entries(res.fieldErrors)) errs[k] = v?.[0];
        showErrors(errs);
      }
      return;
    }
    sessionStorage.removeItem(DRAFT_KEY);
    setDone(res.data!);
  }

  if (done) return <Confirmation details={d} setup={setup} />;

  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-3xl space-y-12">
      <section aria-labelledby="reg-details-title">
        <SectionTitle id="reg-details-title" step={1} title="Your details" />
        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <Field label="Full name" htmlFor="reg-full_name" required error={errors.full_name} className="sm:col-span-2">
            <Input {...aria("full_name")} autoComplete="name" value={d.full_name} onChange={set("full_name")} />
          </Field>
          <Field label="Flat number" htmlFor="reg-flat_number" required error={errors.flat_number} hint="For example B-1203">
            <Input {...aria("flat_number")} autoComplete="off" autoCapitalize="characters" value={d.flat_number} onChange={set("flat_number")} />
          </Field>
          <Field label="Mobile number" htmlFor="reg-mobile" required error={errors.mobile} hint="Only the committee sees this">
            <Input
              {...aria("mobile")}
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              maxLength={16}
              placeholder="10 digits"
              value={d.mobile}
              onChange={(e) => { setD((s) => ({ ...s, mobile: e.target.value.replace(/[^\d +-]/g, "") })); clearError("mobile"); }}
            />
          </Field>
          <fieldset className="sm:col-span-2" aria-describedby={errors.playing_role ? "reg-playing_role-error" : undefined}>
            <legend className="mb-1.5 text-sm font-medium text-mist">
              Playing role<span className="ml-0.5 text-gold" aria-hidden>*</span>
            </legend>
            <div id="reg-playing_role" tabIndex={-1} className="grid grid-cols-3 gap-2 outline-none sm:gap-3">
              {REGISTRATION_ROLES.map((role) => {
                const on = d.playing_role === role;
                return (
                  <label
                    key={role}
                    className={cn(
                      "group relative flex cursor-pointer flex-col items-center gap-2 rounded-xl border px-2 pb-3 pt-4 text-center transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-gold/40",
                      on ? "border-gold bg-gold/15 text-paper shadow-[0_0_0_1px_var(--color-gold)]" : errors.playing_role ? "border-danger text-mist" : "border-line text-mist hover:border-gold/60",
                    )}
                  >
                    <input type="radio" name="playing_role" value={role} checked={on} onChange={set("playing_role")} className="sr-only" />
                    <RoleIcon role={role} className={cn("size-10 transition", on ? "text-gold" : "text-steel group-hover:text-gold-light")} />
                    <span className="font-display text-lg font-bold leading-none sm:text-xl">{ROLE_NAME[role]}</span>
                  </label>
                );
              })}
            </div>
            {errors.playing_role && <p id="reg-playing_role-error" role="alert" className="mt-1.5 text-sm text-danger">{errors.playing_role}</p>}
          </fieldset>
          <Field label="Name to print on your jersey" htmlFor="reg-jersey_name" required error={errors.jersey_name} hint="Up to 15 letters">
            <Input
              {...aria("jersey_name")}
              autoComplete="off"
              autoCapitalize="characters"
              maxLength={15}
              value={d.jersey_name}
              onChange={(e) => { setD((s) => ({ ...s, jersey_name: e.target.value.toUpperCase() })); clearError("jersey_name"); }}
            />
          </Field>
          <fieldset className="sm:col-span-2" aria-describedby={errors.tshirt_size ? "reg-tshirt_size-error" : undefined}>
            <legend className="mb-1.5 text-sm font-medium text-mist">
              T-shirt size<span className="ml-0.5 text-gold" aria-hidden>*</span>
            </legend>
            <div id="reg-tshirt_size" tabIndex={-1} className="flex flex-wrap gap-2 outline-none">
              {TSHIRT_SIZES.map((size) => (
                <label
                  key={size}
                  className={cn(
                    "grid h-11 min-w-14 cursor-pointer place-items-center rounded-lg border px-3 font-semibold transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-gold/40",
                    d.tshirt_size === size ? "border-gold bg-gold text-ink" : errors.tshirt_size ? "border-danger text-mist" : "border-line text-mist hover:border-gold/60",
                  )}
                >
                  <input type="radio" name="tshirt_size" value={size} checked={d.tshirt_size === size} onChange={set("tshirt_size")} className="sr-only" />
                  {size}
                </label>
              ))}
            </div>
            {errors.tshirt_size && <p id="reg-tshirt_size-error" role="alert" className="mt-1.5 text-sm text-danger">{errors.tshirt_size}</p>}
          </fieldset>
          <div className="sm:col-span-2">
            <UploadBox
              id="reg-photo"
              title="Your photo"
              required
              hint="A clear photo of your face, up to 10 MB."
              kind="photo"
              token={token}
              value={photo}
              onChange={(u) => { setPhoto(u); clearError("photo"); }}
              error={errors.photo}
            />
          </div>
        </div>
      </section>

      <section aria-labelledby="reg-pay-title">
        <SectionTitle id="reg-pay-title" step={2} title="Pay the fee" />
        <PaymentPanel setup={setup} />
      </section>

      <section aria-labelledby="reg-confirm-title">
        <SectionTitle id="reg-confirm-title" step={3} title="Confirm and submit" />
        <div className="mt-6 grid gap-5">
          <Field
            label="UPI reference number (UTR)"
            htmlFor="reg-payment_utr"
            required
            error={errors.payment_utr}
            hint="The 12-digit UPI Ref No. in your UPI app, after paying"
          >
            <Input
              {...aria("payment_utr")}
              inputMode="numeric"
              autoComplete="off"
              maxLength={16}
              placeholder="12 digits"
              className="max-w-xs font-display text-xl tracking-[0.12em] tabular"
              value={d.payment_utr}
              onChange={(e) => { setD((s) => ({ ...s, payment_utr: e.target.value.replace(/[^\d ]/g, "") })); clearError("payment_utr"); }}
            />
          </Field>
          <UploadBox
            id="reg-payment_proof"
            title="Payment screenshot (optional)"
            hint="Helps the committee confirm your payment faster"
            kind="payment_proof"
            token={token}
            value={proof}
            onChange={(u) => { setProof(u); clearError("payment_proof"); }}
            error={errors.payment_proof}
            compact
          />
        </div>
        <div className="mt-8 space-y-6 border-t border-line pt-8">
          <div>
            <Checkbox
              id="reg-consent"
              checked={consent}
              onChange={(e) => { setConsent(e.target.checked); clearError("consent"); }}
              aria-invalid={Boolean(errors.consent) || undefined}
              label="My details are correct and I agree to follow the KPL rules and the organising committee's decisions."
              description={
                <>
                  Read the <Link className="text-gold-light underline underline-offset-2" href="/rules" target="_blank">tournament rules</Link>.
                </>
              }
            />
            {errors.consent && <p role="alert" className="ml-7.5 mt-1 text-sm text-danger">{errors.consent}</p>}
          </div>
          <Button type="submit" size="lg" variant="ember" loading={submitting} disabled={!payable} className="w-full sm:w-auto">
            Submit registration
          </Button>
          {!payable && <p className="text-sm text-steel">You can submit once the payment QR code is added above.</p>}
        </div>
      </section>
    </form>
  );
}

function SectionTitle({ id, step, title }: { id: string; step: number; title: string }) {
  return (
    <h2 id={id} className="flex items-center gap-3 font-display text-4xl font-extrabold sm:text-5xl">
      <span className="grid size-10 shrink-0 place-items-center rounded-full border border-gold/60 text-xl text-gold" aria-hidden>
        {step}
      </span>
      {title}
    </h2>
  );
}

/** iPhones save a downloaded image to Files, where UPI apps cannot see it; the share sheet offers "Save Image" to Photos. */
const isIos = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod/i.test(navigator.userAgent);

function PaymentPanel({ setup }: { setup: RegistrationSetup }) {
  const upiId = setup.upiId;
  const [generated, setGenerated] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // The "Pay with a UPI app" button needs a business QR (see lib/upi-qr), so the
  // committee's uploaded QR is read here, the same way Settings reads it.
  const [payLink, setPayLink] = useState<string | null>(null);
  const [noApp, setNoApp] = useState(false);
  useEffect(() => {
    if (!setup.qrUrl) return;
    let live = true;
    readUpiQrFromUrl(setup.qrUrl).then((qr) => {
      if (live) setPayLink(upiPayLink(qr, setup.fee));
    });
    return () => {
      live = false;
    };
  }, [setup.qrUrl, setup.fee]);
  useEffect(() => {
    // Generate a QR only when the committee has not uploaded its own.
    if (!upiId || setup.qrUrl) return;
    let live = true;
    import("qrcode").then((QR) =>
      QR.toDataURL(upiQrText(upiId, setup.payeeName), { margin: 2, width: 480, errorCorrectionLevel: "M", color: { dark: "#05070d", light: "#ffffff" } }).then(
        (url) => {
          if (live) setGenerated(url);
        },
      ),
    );
    return () => {
      live = false;
    };
  }, [upiId, setup.payeeName, setup.qrUrl]);

  const fee = setup.fee.toLocaleString("en-IN");
  const qr = setup.qrUrl ?? generated;
  const ready = Boolean(setup.qrUrl || upiId);

  // If the page is still showing a few seconds after the tap, no UPI app opened
  // (no app installed, or an in-app browser that cannot open one).
  function openedApp() {
    setNoApp(false);
    const timer = setTimeout(() => {
      if (document.visibilityState === "visible") setNoApp(true);
    }, 2500);
    document.addEventListener("visibilitychange", () => clearTimeout(timer), { once: true });
  }

  async function copy() {
    if (!upiId) return;
    try {
      await navigator.clipboard.writeText(upiId);
      toast.success("UPI ID copied. In your UPI app, choose Pay to UPI ID and paste it.");
    } catch {
      toast.error("Copy failed. Press and hold the UPI ID to select and copy it.");
    }
  }

  // A player paying on the same phone cannot scan its own screen, so they save
  // the QR and pick it from the gallery in their UPI app's scanner.
  async function saveQr() {
    if (!qr) return;
    setSaving(true);
    try {
      const blob = await (await fetch(qr)).blob();
      const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
      const file = new File([blob], `KPL-payment-QR.${ext}`, { type: blob.type || "image/png" });
      if (isIos() && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
          toast.success("Choose Save Image, then scan it from Photos in your UPI app.");
        } catch (e) {
          if ((e as Error).name !== "AbortError") throw e;
        }
        return;
      }
      const url = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      toast.success("QR code saved. In your UPI app, tap Scan, then the gallery icon, and choose it.");
    } catch {
      toast.error("The QR code could not be saved. Press and hold it and choose Save image or Download image.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-6 overflow-hidden rounded-2xl border border-line bg-night/60">
      <div className="flex items-center justify-between gap-4 border-b border-line bg-gold/5 px-5 py-4 sm:px-6">
        <div>
          <p className="font-semibold text-paper">Registration fee</p>
          <p className="mt-0.5 text-sm text-mist">Includes your KPL jersey and player food coupon</p>
        </div>
        <p className="font-display text-4xl font-extrabold text-gold-light tabular">₹{fee}</p>
      </div>

      {ready ? (
        <div className="grid gap-6 p-5 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-8 sm:p-6">
          <div className="mx-auto aspect-square w-56 overflow-hidden rounded-xl bg-white p-1.5 sm:w-48">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt="UPI QR code for the registration fee" className="size-full object-contain" />
            ) : (
              <div className="grid size-full place-items-center"><Loader2 className="size-6 animate-spin text-night" aria-hidden /></div>
            )}
          </div>

          <div className="space-y-4">
            <p className="text-paper">
              <span className="hidden sm:inline">Scan the QR code with any UPI app.</span>
              <span className="sm:hidden">Paying on this phone? Save the QR code, then choose it from the gallery in your UPI app&rsquo;s scanner.</span>
            </p>
            {payLink && (
              <div className="space-y-2 sm:hidden">
                <a href={payLink} onClick={openedApp} className={buttonClass("gold", "lg", "w-full")}>
                  <Smartphone className="size-4" aria-hidden /> Open UPI app
                </a>
                {noApp && (
                  <p role="status" className="text-sm text-mist">
                    No UPI app opened? Open this page in Chrome or Safari, or save the QR code instead.
                  </p>
                )}
              </div>
            )}
            {qr && (
              <Button type="button" variant="outline" className="w-full sm:w-auto" loading={saving} onClick={saveQr}>
                <ImageDown className="size-4" aria-hidden /> Save QR code
              </Button>
            )}
            {upiId && (
              <div className="border-t border-line pt-4">
                <p className="text-sm text-steel">Or pay to UPI ID</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="min-w-0 flex-1 select-all break-all rounded-lg border border-line bg-ink/60 px-3 py-2 font-semibold text-paper">{upiId}</span>
                  <Button type="button" size="sm" variant="subtle" onClick={copy} aria-label="Copy UPI ID">
                    <Copy className="size-4" aria-hidden /> Copy
                  </Button>
                </div>
                <p className="mt-1.5 text-xs text-steel">Your app will show the name {setup.payeeName}</p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-4 p-5 sm:p-6">
          <QrCode className="size-8 shrink-0 text-steel" aria-hidden />
          <p className="text-sm text-mist">The payment QR code is coming soon. You can fill in your details now and submit once it appears.</p>
        </div>
      )}
    </div>
  );
}

async function uploadFile(token: string, kind: "photo" | "payment_proof", file: File): Promise<Uploaded> {
  const rule = UPLOAD_RULES[kind];
  if (!(rule.mimes as readonly string[]).includes(file.type)) {
    throw new Error(kind === "payment_proof" ? "Choose a JPG, PNG, WebP or PDF file." : "Choose a JPG, PNG or WebP photo.");
  }
  if (file.size > rule.maxBytes) throw new Error(`Choose a file smaller than ${rule.maxBytes / 1024 / 1024} MB.`);
  // Shrink photos and screenshots on the phone before sending them. Screenshots keep more pixels so the text stays readable.
  file = await shrinkImage(file, { maxSide: kind === "photo" ? 1600 : 2000 });
  const signed = await requestUploadUrl({ submission_token: token, kind, mime_type: file.type, size_bytes: file.size });
  if (!signed.ok) throw new Error(signed.error);
  const { bucket, path, token: uploadToken, url } = signed.data!;
  if (url) {
    await putToSignedUrl(url, file);
  } else {
    const { error } = await getBrowserClient().storage.from(bucket).uploadToSignedUrl(path, uploadToken!, file, { contentType: file.type });
    if (error) throw new Error("The upload did not finish. Check your connection and try again.");
  }
  return { path, file_name: file.name.slice(0, 200), mime_type: file.type, size_bytes: file.size };
}

function UploadBox({
  id, title, hint, required, kind, token, value, onChange, error, compact,
}: {
  id: string;
  title: string;
  hint: string;
  required?: boolean;
  kind: "photo" | "payment_proof";
  token: string;
  value: Uploaded | null;
  onChange: (u: Uploaded | null) => void;
  error?: string;
  compact?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const u = await uploadFile(token, kind, file);
      onChange({ ...u, preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  const accept = UPLOAD_RULES[kind].mimes.join(",");
  const noun = kind === "photo" ? "photo" : "screenshot";

  const buttons = (
    <div className="relative flex gap-2">
      <Button
        id={id}
        type="button"
        size="sm"
        variant={value ? "subtle" : "outline"}
        loading={busy}
        onClick={() => input.current?.click()}
        aria-describedby={error ? `${id}-error` : `${id}-hint`}
        className={value?.preview && !compact ? "bg-ink/80 backdrop-blur" : undefined}
      >
        {!busy && !value && <UploadCloud className="size-4" aria-hidden />}
        {value ? `Replace ${noun}` : `Choose ${noun}`}
      </Button>
      {value && !required && (
        <Button type="button" size="sm" variant="subtle" onClick={() => onChange(null)} aria-label={`Remove ${noun}`}>
          <Trash2 className="size-4" aria-hidden />
        </Button>
      )}
      <input ref={input} type="file" accept={accept} className="hidden" tabIndex={-1} onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );

  return (
    <div>
      <p className="mb-1.5 text-sm font-medium text-mist">
        {title}
        {required && <span className="ml-0.5 text-gold" aria-hidden>*</span>}
      </p>
      {compact ? (
        <div className={cn("flex flex-wrap items-center gap-3 rounded-xl border border-dashed p-3", error ? "border-danger" : "border-line")}>
          {value ? (
            <span className="flex min-w-0 flex-1 items-center gap-2 text-sm text-mist">
              <FileText className="size-4 shrink-0 text-gold" aria-hidden /> <span className="truncate">{value.file_name}</span>
            </span>
          ) : (
            <span className="flex-1 text-sm text-steel">No file chosen</span>
          )}
          {buttons}
        </div>
      ) : (
        <div
          className={cn(
            "relative flex aspect-[4/3] max-w-sm flex-col items-center justify-center gap-3 overflow-hidden rounded-2xl border border-dashed bg-night/50 p-4 text-center",
            error ? "border-danger" : "border-line",
          )}
        >
          {value?.preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value.preview} alt="" className="absolute inset-0 size-full object-cover" />
          ) : value ? (
            <p className="flex items-center gap-2 text-sm text-mist"><CheckCircle2 className="size-4 text-success" aria-hidden /> {value.file_name}</p>
          ) : busy ? (
            <Loader2 className="size-7 animate-spin text-gold" aria-hidden />
          ) : (
            <ImageUp className="size-8 text-steel" aria-hidden />
          )}
          <div className={cn(value?.preview && "mt-auto")}>{buttons}</div>
        </div>
      )}
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm text-danger">{error}</p>
      ) : (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-steel">{hint}</p>
      )}
    </div>
  );
}

function Confirmation({ details, setup }: { details: Details; setup: RegistrationSetup }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "start" });
    ref.current?.focus();
  }, []);
  return (
    <div ref={ref} tabIndex={-1} className="mx-auto max-w-2xl scroll-mt-32 text-center outline-none" role="status">
      <CheckCircle2 className="mx-auto size-14 text-success" aria-hidden />
      <h2 className="mt-5 font-display text-5xl font-extrabold">Registration received</h2>
      <p className="mt-3 text-lg text-mist">Thank you, {details.full_name.trim().split(" ")[0]}. You are registered for {setup.tournament}.</p>
      <p className="mx-auto mt-6 max-w-lg text-sm text-steel">
        The committee will check your ₹{setup.fee.toLocaleString("en-IN")} payment and confirm your place in the player auction. Nothing more to do for now.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href="/important-dates" className={buttonClass("gold", "lg")}>Important dates</Link>
        <Link href="/" className={buttonClass("outline", "lg")}>Back to home</Link>
      </div>
    </div>
  );
}
