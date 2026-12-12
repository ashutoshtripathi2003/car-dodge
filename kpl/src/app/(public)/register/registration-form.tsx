"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, CheckCircle2, Download, FileText, ImageUp, Loader2, Trash2, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonClass } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { cn } from "@/components/ui/cn";
import { getBrowserClient } from "@/lib/supabase/client";
import { downloadAcknowledgement } from "@/lib/ack-pdf";
import { formatDob, ageFromDob } from "@/lib/format";
import {
  BATTING_STYLES, BOWLING_STYLES, DOCUMENT_TYPES, GENDERS, PLAYING_ROLES, SKILL_LEVELS, label, type DocumentType,
} from "@/lib/labels";
import { consentSchema, cricketSchema, personalSchema, UPLOAD_RULES, type UploadKind } from "@/lib/validation";
import { requestUploadUrl, submitRegistration } from "./actions";

export interface RegistrationRules {
  tournament: string;
  minAge: number | null;
  maxAge: number | null;
  requireGender: boolean;
  requireAddress: boolean;
  requireIdDocument: boolean;
}

interface Uploaded {
  path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  preview?: string;
}
interface Doc extends Uploaded {
  doc_type: DocumentType;
}
type Errors = Record<string, string | undefined>;

const STEPS = ["Personal details", "Cricket profile", "Photos and documents", "Review and submit"] as const;
const DRAFT_KEY = "kpl-registration-draft";

const emptyPersonal = { full_name: "", date_of_birth: "", gender: "", mobile: "", whatsapp: "", email: "", city: "", address: "" };
const emptyCricket = {
  playing_role: "", batting_style: "", bowling_style: "", experience_years: "", experience_summary: "",
  previous_tournaments: "", achievements: "", preferred_position: "", skill_level: "",
};

function flatErrors(issues: { path: PropertyKey[]; message: string }[]): Errors {
  const out: Errors = {};
  for (const i of issues) {
    const k = String(i.path[0] ?? "_form");
    out[k] ??= i.message;
  }
  return out;
}

export function RegistrationForm({ rules }: { rules: RegistrationRules }) {
  const reduce = useReducedMotion();
  const [step, setStep] = useState(0);
  const [token, setToken] = useState("");
  const [personal, setPersonal] = useState(emptyPersonal);
  const [cricket, setCricket] = useState(emptyCricket);
  const [photo, setPhoto] = useState<Uploaded | null>(null);
  const [actionPhoto, setActionPhoto] = useState<Uploaded | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [consent, setConsent] = useState({ declaration_accurate: false, consent_rules: false, consent_data: false });
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{ registration_id: string; submitted_at: string } | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loaded = useRef(false);

  // Restore an unfinished draft from this browser tab only (sessionStorage is
  // cleared when the tab closes, which matters on shared devices).
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- one-time restore from sessionStorage, which the server cannot read */
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        setToken(typeof d.token === "string" && d.token.length === 36 ? d.token : crypto.randomUUID());
        setPersonal({ ...emptyPersonal, ...d.personal });
        setCricket({ ...emptyCricket, ...d.cricket });
        setPhoto(d.photo ?? null);
        setActionPhoto(d.actionPhoto ?? null);
        setDocs(d.docs ?? []);
        setStep(Math.min(d.step ?? 0, 3));
      } else {
        setToken(crypto.randomUUID());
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
    sessionStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ token, personal, cricket, photo: strip(photo), actionPhoto: strip(actionPhoto), docs, step }),
    );
  }, [token, personal, cricket, photo, actionPhoto, docs, step, done]);

  const go = (n: number) => {
    setStep(n);
    setErrors({});
    requestAnimationFrame(() => {
      headingRef.current?.focus();
      headingRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    });
  };

  function computeErrors(n: number): Errors {
    let errs: Errors = {};
    if (n === 0) {
      const r = personalSchema.safeParse(personal);
      if (!r.success) errs = flatErrors(r.error.issues);
      if (rules.requireGender && !personal.gender) errs.gender ??= "Choose your gender";
      if (rules.requireAddress && !personal.address.trim()) errs.address ??= "Enter your address";
      if (!errs.date_of_birth && personal.date_of_birth) {
        const age = ageFromDob(personal.date_of_birth) ?? 0;
        if ((rules.minAge !== null && age < rules.minAge) || (rules.maxAge !== null && age > rules.maxAge)) {
          errs.date_of_birth = ageRuleText(rules) ?? "Your age is outside the eligibility range";
        }
      }
    }
    if (n === 1) {
      const r = cricketSchema.safeParse(cricket);
      if (!r.success) errs = flatErrors(r.error.issues);
    }
    if (n === 2) {
      if (!photo) errs.photo = "Upload a recent profile photograph";
      if (rules.requireIdDocument && !docs.some((d) => d.doc_type === "identity")) errs.documents = "Upload an identity document";
    }
    if (n === 3) {
      const r = consentSchema.safeParse(consent);
      if (!r.success) errs = flatErrors(r.error.issues);
    }
    return errs;
  }

  function validate(n: number): boolean {
    const errs = computeErrors(n);
    setErrors(errs);
    const first = Object.keys(errs)[0];
    if (first) {
      requestAnimationFrame(() => document.getElementById(`reg-${first}`)?.focus());
      return false;
    }
    return true;
  }

  async function submit() {
    for (const n of [0, 1, 2, 3]) {
      if (Object.keys(computeErrors(n)).length) {
        if (n !== step) go(n);
        requestAnimationFrame(() => validate(n));
        return;
      }
    }
    setSubmitting(true);
    const strip = ({ preview: _p, ...u }: Uploaded) => u;
    const res = await submitRegistration({
      submission_token: token,
      personal,
      cricket,
      uploads: {
        photo: photo ? strip(photo) : null,
        action_photo: actionPhoto ? strip(actionPhoto) : null,
        documents: docs.map(({ preview: _p, ...d }) => d),
      },
      consent,
    });
    setSubmitting(false);
    if (!res.ok) {
      toast.error(res.error);
      if (res.fieldErrors) {
        const keys = Object.keys(res.fieldErrors);
        const target = keys.find((k) => k.startsWith("personal")) ? 0 : keys.find((k) => k.startsWith("cricket")) ? 1 : keys.find((k) => k.startsWith("uploads")) ? 2 : 3;
        go(target);
        const errs: Errors = {};
        for (const [k, v] of Object.entries(res.fieldErrors)) errs[k.split(".").slice(1).join(".") || k] = v?.[0];
        setErrors(errs);
      }
      return;
    }
    sessionStorage.removeItem(DRAFT_KEY);
    setDone(res.data!);
  }

  if (done) {
    return <Confirmation done={done} personal={personal} cricket={cricket} tournament={rules.tournament} />;
  }

  const setP = (k: keyof typeof emptyPersonal) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setPersonal((s) => ({ ...s, [k]: e.target.value }));
  const setC = (k: keyof typeof emptyCricket) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setCricket((s) => ({ ...s, [k]: e.target.value }));
  const err = (k: string) => errors[k];
  const aria = (k: string) => ({ id: `reg-${k}`, "aria-invalid": Boolean(errors[k]) || undefined, "aria-describedby": errors[k] ? `reg-${k}-error` : undefined });

  return (
    <div className="grid gap-10 lg:grid-cols-[260px_1fr]">
      <ol className="flex gap-2 overflow-x-auto lg:flex-col lg:gap-0" aria-label="Registration steps">
        {STEPS.map((s, i) => {
          const state = i < step ? "done" : i === step ? "current" : "todo";
          return (
            <li key={s} className="relative flex shrink-0 items-center gap-3 lg:pb-8 lg:last:pb-0">
              {i < STEPS.length - 1 && <span className="absolute left-[17px] top-10 hidden h-[calc(100%-2.75rem)] w-px bg-line lg:block" aria-hidden />}
              <button
                type="button"
                onClick={() => i < step && go(i)}
                disabled={i >= step}
                aria-current={state === "current" ? "step" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-full py-1 pr-3 text-left text-sm transition disabled:cursor-default",
                  state === "current" ? "text-paper" : state === "done" ? "text-mist hover:text-gold-light" : "text-steel",
                )}
              >
                <span
                  className={cn(
                    "grid size-9 shrink-0 place-items-center rounded-full border font-display text-lg font-bold",
                    state === "current" && "border-gold bg-gold text-ink",
                    state === "done" && "border-gold/60 text-gold",
                    state === "todo" && "border-line text-steel",
                  )}
                >
                  {state === "done" ? <Check className="size-4" aria-hidden /> : i + 1}
                </span>
                <span className={cn("font-medium", state !== "current" && "max-lg:sr-only")}>{s}</span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="min-w-0">
        <h2 ref={headingRef} tabIndex={-1} className="scroll-mt-28 font-display text-4xl font-extrabold outline-none sm:text-5xl">
          {STEPS[step]}
        </h2>
        <p className="mt-2 text-sm text-steel">
          Step {step + 1} of {STEPS.length}. Fields marked <span className="text-gold">*</span> are required.
        </p>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step}
            initial={reduce ? false : { opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduce ? undefined : { opacity: 0, x: -16 }}
            transition={{ duration: 0.18 }}
            className="mt-8"
          >
            {step === 0 && (
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Full name" htmlFor="reg-full_name" required error={err("full_name")} className="sm:col-span-2" hint="As it appears on your identity document">
                  <Input {...aria("full_name")} autoComplete="name" value={personal.full_name} onChange={setP("full_name")} />
                </Field>
                <Field label="Date of birth" htmlFor="reg-date_of_birth" required error={err("date_of_birth")} hint={ageRuleText(rules) ?? undefined}>
                  <Input {...aria("date_of_birth")} type="date" autoComplete="bday" max={new Date().toISOString().slice(0, 10)} value={personal.date_of_birth} onChange={setP("date_of_birth")} />
                </Field>
                <Field label="Gender" htmlFor="reg-gender" required={rules.requireGender} error={err("gender")}>
                  <Select {...aria("gender")} value={personal.gender} onChange={setP("gender")}>
                    <option value="">{rules.requireGender ? "Choose" : "Prefer not to say"}</option>
                    {GENDERS.map((g) => <option key={g} value={g}>{label(g)}</option>)}
                  </Select>
                </Field>
                <Field label="Mobile number" htmlFor="reg-mobile" required error={err("mobile")} hint="10-digit Indian mobile number. Each number can register once.">
                  <Input {...aria("mobile")} type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="98765 43210" value={personal.mobile} onChange={setP("mobile")} />
                </Field>
                <Field label="WhatsApp number" htmlFor="reg-whatsapp" error={err("whatsapp")} hint="Leave blank if it is the same as your mobile">
                  <Input {...aria("whatsapp")} type="tel" inputMode="numeric" value={personal.whatsapp} onChange={setP("whatsapp")} />
                </Field>
                <Field label="Email" htmlFor="reg-email" error={err("email")}>
                  <Input {...aria("email")} type="email" autoComplete="email" value={personal.email} onChange={setP("email")} />
                </Field>
                <Field label="City or village" htmlFor="reg-city" required error={err("city")}>
                  <Input {...aria("city")} autoComplete="address-level2" value={personal.city} onChange={setP("city")} />
                </Field>
                <Field label="Address" htmlFor="reg-address" required={rules.requireAddress} error={err("address")} className="sm:col-span-2">
                  <Textarea {...aria("address")} autoComplete="street-address" rows={3} className="min-h-20" value={personal.address} onChange={setP("address")} />
                </Field>
              </div>
            )}

            {step === 1 && (
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Playing role" htmlFor="reg-playing_role" required error={err("playing_role")}>
                  <Select {...aria("playing_role")} value={cricket.playing_role} onChange={setC("playing_role")}>
                    <option value="">Choose</option>
                    {PLAYING_ROLES.map((r) => <option key={r} value={r}>{label(r)}</option>)}
                  </Select>
                </Field>
                <Field label="Skill level" htmlFor="reg-skill_level" required error={err("skill_level")}>
                  <Select {...aria("skill_level")} value={cricket.skill_level} onChange={setC("skill_level")}>
                    <option value="">Choose</option>
                    {SKILL_LEVELS.map((r) => <option key={r} value={r}>{label(r)}</option>)}
                  </Select>
                </Field>
                <Field label="Batting style" htmlFor="reg-batting_style" required error={err("batting_style")}>
                  <Select {...aria("batting_style")} value={cricket.batting_style} onChange={setC("batting_style")}>
                    <option value="">Choose</option>
                    {BATTING_STYLES.map((r) => <option key={r} value={r}>{label(r)}</option>)}
                  </Select>
                </Field>
                <Field label="Bowling style" htmlFor="reg-bowling_style" required error={err("bowling_style")}>
                  <Select {...aria("bowling_style")} value={cricket.bowling_style} onChange={setC("bowling_style")}>
                    <option value="">Choose</option>
                    {BOWLING_STYLES.map((r) => <option key={r} value={r}>{label(r)}</option>)}
                  </Select>
                </Field>
                <Field label="Years of playing experience" htmlFor="reg-experience_years" error={err("experience_years")}>
                  <Input {...aria("experience_years")} type="number" min={0} max={60} inputMode="numeric" value={cricket.experience_years} onChange={setC("experience_years")} />
                </Field>
                <Field label="Preferred batting position or field" htmlFor="reg-preferred_position" error={err("preferred_position")} hint="For example: opener, middle order, slips">
                  <Input {...aria("preferred_position")} value={cricket.preferred_position} onChange={setC("preferred_position")} />
                </Field>
                <Field label="About your game" htmlFor="reg-experience_summary" error={err("experience_summary")} className="sm:col-span-2">
                  <Textarea {...aria("experience_summary")} value={cricket.experience_summary} onChange={setC("experience_summary")} />
                </Field>
                <Field label="Previous tournaments" htmlFor="reg-previous_tournaments" error={err("previous_tournaments")} className="sm:col-span-2">
                  <Textarea {...aria("previous_tournaments")} value={cricket.previous_tournaments} onChange={setC("previous_tournaments")} />
                </Field>
                <Field label="Achievements" htmlFor="reg-achievements" error={err("achievements")} className="sm:col-span-2" hint="Awards, best scores or figures, representative honours">
                  <Textarea {...aria("achievements")} value={cricket.achievements} onChange={setC("achievements")} />
                </Field>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-8">
                <div className="grid gap-5 sm:grid-cols-2">
                  <PhotoUpload
                    id="reg-photo"
                    title="Profile photograph"
                    required
                    hint="A clear, front-facing photo. JPG, PNG or WebP up to 5 MB."
                    kind="photo"
                    token={token}
                    value={photo}
                    onChange={setPhoto}
                    error={err("photo")}
                  />
                  <PhotoUpload
                    id="reg-action_photo"
                    title="Action photo"
                    hint="Optional. You batting, bowling or keeping."
                    kind="action_photo"
                    token={token}
                    value={actionPhoto}
                    onChange={setActionPhoto}
                  />
                </div>
                <DocumentUploads token={token} docs={docs} setDocs={setDocs} error={err("documents")} requireId={rules.requireIdDocument} />
                <p className="text-sm text-steel">
                  Your photos and documents are stored privately. Only the organising committee can open them, and they are never shown on the public website without your squad selection.
                </p>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-8">
                <Review title="Personal details" onEdit={() => go(0)} rows={[
                  ["Full name", personal.full_name],
                  ["Date of birth", personal.date_of_birth && `${formatDob(personal.date_of_birth)} (age ${ageFromDob(personal.date_of_birth)})`],
                  ["Gender", personal.gender && label(personal.gender)],
                  ["Mobile", personal.mobile],
                  ["WhatsApp", personal.whatsapp],
                  ["Email", personal.email],
                  ["City", personal.city],
                  ["Address", personal.address],
                ]} />
                <Review title="Cricket profile" onEdit={() => go(1)} rows={[
                  ["Playing role", label(cricket.playing_role)],
                  ["Batting", label(cricket.batting_style)],
                  ["Bowling", label(cricket.bowling_style)],
                  ["Skill level", label(cricket.skill_level)],
                  ["Experience", cricket.experience_years && `${cricket.experience_years} years`],
                  ["Preferred position", cricket.preferred_position],
                  ["About your game", cricket.experience_summary],
                  ["Previous tournaments", cricket.previous_tournaments],
                  ["Achievements", cricket.achievements],
                ]} />
                <Review title="Photos and documents" onEdit={() => go(2)} rows={[
                  ["Profile photo", photo?.file_name],
                  ["Action photo", actionPhoto?.file_name],
                  ["Documents", docs.map((d) => `${d.file_name} (${label(d.doc_type)})`).join(", ")],
                ]} />

                <fieldset className="space-y-4 rounded-2xl border border-line bg-night/50 p-5">
                  <legend className="px-1 text-sm font-semibold text-paper">Declaration</legend>
                  {([
                    ["declaration_accurate", "The information I have provided is true and complete.", "False information can lead to disqualification at any stage of the tournament."],
                    ["consent_rules", "I agree to follow the KPL 2027 rules and the decisions of the organising committee.", <span key="r">Read the <Link className="text-gold-light underline underline-offset-2" href="/about/rules" target="_blank">tournament rules</Link> and <Link className="text-gold-light underline underline-offset-2" href="/about/eligibility" target="_blank">eligibility criteria</Link>.</span>],
                    ["consent_data", "I allow KPL to store and process my details for registration, the player auction and tournament operations.", "Your contact details and documents are never published. Your name, photo and playing role may appear on team pages if you are selected."],
                  ] as const).map(([k, l, d]) => (
                    <div key={k}>
                      <Checkbox
                        id={`reg-${k}`}
                        checked={consent[k]}
                        onChange={(e) => setConsent((s) => ({ ...s, [k]: e.target.checked }))}
                        label={l}
                        description={d}
                        aria-invalid={Boolean(errors[k]) || undefined}
                      />
                      {errors[k] && <p role="alert" className="ml-7.5 mt-1 text-sm text-danger">{errors[k]}</p>}
                    </div>
                  ))}
                </fieldset>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
          {step > 0 ? (
            <Button variant="ghost" size="lg" onClick={() => go(step - 1)} disabled={submitting}>
              Back
            </Button>
          ) : (
            <span />
          )}
          {step < 3 ? (
            <Button size="lg" onClick={() => validate(step) && go(step + 1)}>
              Continue to {STEPS[step + 1].toLowerCase()}
            </Button>
          ) : (
            <Button size="lg" variant="ember" loading={submitting} onClick={submit}>
              Submit registration
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function ageRuleText(r: RegistrationRules) {
  if (r.minAge !== null && r.maxAge !== null) return `Players must be aged ${r.minAge} to ${r.maxAge}`;
  if (r.minAge !== null) return `Players must be at least ${r.minAge} years old`;
  if (r.maxAge !== null) return `Players must be ${r.maxAge} or younger`;
  return null;
}

async function uploadFile(token: string, kind: UploadKind, file: File): Promise<Uploaded> {
  const rule = UPLOAD_RULES[kind];
  if (!(rule.mimes as readonly string[]).includes(file.type)) {
    throw new Error(kind === "document" ? "Choose a PDF, JPG, PNG or WebP file." : "Choose a JPG, PNG or WebP image.");
  }
  if (file.size > rule.maxBytes) throw new Error(`Choose a file smaller than ${rule.maxBytes / 1024 / 1024} MB.`);
  const signed = await requestUploadUrl({ submission_token: token, kind, mime_type: file.type, size_bytes: file.size });
  if (!signed.ok) throw new Error(signed.error);
  const { bucket, path, token: uploadToken } = signed.data!;
  const { error } = await getBrowserClient().storage.from(bucket).uploadToSignedUrl(path, uploadToken, file, { contentType: file.type });
  if (error) throw new Error("The upload did not finish. Check your connection and try again.");
  return { path, file_name: file.name.slice(0, 200), mime_type: file.type, size_bytes: file.size };
}

function PhotoUpload({
  id, title, hint, required, kind, token, value, onChange, error,
}: {
  id: string;
  title: string;
  hint: string;
  required?: boolean;
  kind: "photo" | "action_photo";
  token: string;
  value: Uploaded | null;
  onChange: (u: Uploaded | null) => void;
  error?: string;
}) {
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const u = await uploadFile(token, kind, file);
      onChange({ ...u, preview: URL.createObjectURL(file) });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium text-mist">
        {title}
        {required && <span className="ml-0.5 text-gold" aria-hidden>*</span>}
      </p>
      <div
        className={cn(
          "relative flex aspect-[4/3] flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border border-dashed bg-night/50 p-4 text-center",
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
        <div className={cn("relative flex gap-2", value?.preview && "mt-auto")}>
          <Button
            id={id}
            type="button"
            size="sm"
            variant={value ? "subtle" : "outline"}
            loading={busy}
            onClick={() => input.current?.click()}
            aria-describedby={error ? `${id}-error` : `${id}-hint`}
            className={value?.preview ? "bg-ink/80 backdrop-blur" : undefined}
          >
            {value ? "Replace photo" : "Choose photo"}
          </Button>
          {value && !required && (
            <Button type="button" size="sm" variant="subtle" className="bg-ink/80 backdrop-blur" onClick={() => onChange(null)}>
              Remove
            </Button>
          )}
        </div>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" tabIndex={-1} onChange={(e) => pick(e.target.files?.[0])} />
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm text-danger">{error}</p>
      ) : (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-steel">{hint}</p>
      )}
    </div>
  );
}

function DocumentUploads({
  token, docs, setDocs, error, requireId,
}: {
  token: string;
  docs: Doc[];
  setDocs: React.Dispatch<React.SetStateAction<Doc[]>>;
  error?: string;
  requireId: boolean;
}) {
  const [type, setType] = useState<DocumentType>("identity");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const u = await uploadFile(token, "document", file);
      setDocs((d) => [...d, { ...u, doc_type: type }]);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <div>
      <p className="text-sm font-medium text-mist">
        Documents{requireId && <span className="ml-0.5 text-gold" aria-hidden>*</span>}
      </p>
      <p className="mt-0.5 text-xs text-steel">
        {requireId ? "An identity document (Aadhaar, school ID or similar) is required. " : "Optional. "}
        Add certificates or proof of age if you have them. PDF, JPG, PNG or WebP up to 10 MB each, at most 5 files.
      </p>
      {docs.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
          {docs.map((d) => (
            <li key={d.path} className="flex items-center gap-3 px-4 py-3 text-sm">
              <FileText className="size-4 shrink-0 text-gold" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{d.file_name}</span>
              <span className="text-steel">{label(d.doc_type)}</span>
              <button type="button" className="rounded p-1 text-steel hover:text-danger" onClick={() => setDocs((x) => x.filter((y) => y.path !== d.path))} aria-label={`Remove ${d.file_name}`}>
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {docs.length < 5 && (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <Field label="Document type" htmlFor="reg-doc-type" className="w-56">
            <Select id="reg-doc-type" value={type} onChange={(e) => setType(e.target.value as DocumentType)}>
              {DOCUMENT_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}
            </Select>
          </Field>
          <Button id="reg-documents" type="button" variant="outline" size="lg" loading={busy} onClick={() => input.current?.click()} aria-invalid={Boolean(error) || undefined}>
            {!busy && <UploadCloud className="size-4" aria-hidden />} Upload document
          </Button>
          <input ref={input} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="hidden" tabIndex={-1} onChange={(e) => pick(e.target.files?.[0])} />
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}

function Review({ title, rows, onEdit }: { title: string; rows: [string, string | undefined | null][]; onEdit: () => void }) {
  const shown = rows.filter(([, v]) => v);
  return (
    <section className="rounded-2xl border border-line">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h3 className="font-semibold">{title}</h3>
        <Button variant="ghost" size="sm" onClick={onEdit}>Edit</Button>
      </div>
      <dl className="grid gap-x-6 gap-y-3 px-5 py-4 text-sm sm:grid-cols-[180px_1fr]">
        {shown.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-steel">{k}</dt>
            <dd className="whitespace-pre-line break-words text-paper">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Confirmation({
  done, personal, cricket, tournament,
}: {
  done: { registration_id: string; submitted_at: string };
  personal: typeof emptyPersonal;
  cricket: typeof emptyCricket;
  tournament: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "start" });
    ref.current?.focus();
  }, []);
  const ack = useMemo(
    () => ({
      registration_id: done.registration_id,
      submitted_at: done.submitted_at,
      full_name: personal.full_name,
      playing_role: cricket.playing_role,
      batting_style: cricket.batting_style,
      bowling_style: cricket.bowling_style,
      mobile: personal.mobile.replace(/\D/g, "").slice(-10),
      city: personal.city,
      tournament,
    }),
    [done, personal, cricket, tournament],
  );
  return (
    <div ref={ref} tabIndex={-1} className="mx-auto max-w-2xl scroll-mt-32 text-center outline-none" role="status">
      <CheckCircle2 className="mx-auto size-14 text-success" aria-hidden />
      <h2 className="mt-5 font-display text-5xl font-extrabold">Registration received</h2>
      <p className="mt-3 text-mist">Thank you, {personal.full_name.split(" ")[0]}. Your Registration ID is</p>
      <p className="mt-4 font-display text-7xl font-black tracking-wide text-metal tabular sm:text-8xl">{done.registration_id}</p>
      <p className="mx-auto mt-6 max-w-lg text-sm text-steel">
        Save this ID. You will need it with your mobile number and date of birth to check your status. The organising committee reviews every registration before the auction.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button size="lg" onClick={() => downloadAcknowledgement(ack)}>
          <Download className="size-4" aria-hidden /> Download acknowledgement
        </Button>
        <Link href="/register/status" className={buttonClass("outline", "lg")}>
          Check registration status
        </Link>
      </div>
    </div>
  );
}
