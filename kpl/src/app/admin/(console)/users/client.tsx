"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, ShieldCheck, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { ADMIN_ROLES, label, type AdminRole } from "@/lib/labels";
import { ROLE_DESCRIPTIONS } from "@/lib/permissions";
import { formatDateTime } from "@/lib/format";
import { createAdmin, deleteAdmin, removeAdminMfa, resetAdminPassword, setAdminActive, updateAdmin } from "./actions";

interface Admin { id: string; email: string; full_name: string; role: AdminRole; is_active: boolean; must_change_password: boolean; last_login_at: string | null; created_at: string; mfa: boolean }

function PasswordReveal({ password, email, onClose }: { password: string | null; email: string; onClose: () => void }) {
  return (
    <Dialog open={Boolean(password)} onClose={onClose} title="Temporary password" description="Shown once. Share it privately; they must choose a new password when they first sign in."
      footer={<Button onClick={onClose}>Done</Button>}>
      <div className="space-y-3">
        <p className="text-sm text-mist">{email}</p>
        <div className="flex items-center gap-2 rounded-lg border border-line bg-ink px-4 py-3">
          <code className="flex-1 select-all break-all font-mono text-base text-gold-light">{password}</code>
          <Button size="sm" variant="ghost" aria-label="Copy password" onClick={() => { navigator.clipboard.writeText(password ?? ""); toast.success("Copied"); }}><Copy className="size-4" /></Button>
        </div>
      </div>
    </Dialog>
  );
}

function RolePicker({ value, onChange, id }: { value: AdminRole; onChange: (r: AdminRole) => void; id: string }) {
  return (
    <Field label="Role" htmlFor={id} hint={ROLE_DESCRIPTIONS[value]}>
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value as AdminRole)}>
        {ADMIN_ROLES.map((r) => <option key={r} value={r}>{label(r)}</option>)}
      </Select>
    </Field>
  );
}

export function NewAdminButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ full_name: "", email: "", role: "registration_admin" as AdminRole });
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [reveal, setReveal] = useState<{ password: string; email: string } | null>(null);
  const [busy, start] = useTransition();
  const close = () => { setOpen(false); setErrors({}); };
  return (
    <>
      <Button onClick={() => setOpen(true)}><UserPlus className="size-4" aria-hidden /> Add administrator</Button>
      <Dialog open={open} onClose={close} title="Add administrator" description="They get a temporary password and must set their own at first sign-in."
        footer={<><Button variant="ghost" onClick={close}>Cancel</Button><Button form="new-admin" type="submit" loading={busy}>Add administrator</Button></>}>
        <form id="new-admin" className="space-y-4" noValidate onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await createAdmin(v);
            if (r.ok) { close(); setReveal({ password: r.data!.password, email: v.email }); setV({ full_name: "", email: "", role: "registration_admin" }); router.refresh(); }
            else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
          });
        }}>
          <Field label="Full name" htmlFor="na-name" error={errors.full_name}><Input id="na-name" value={v.full_name} onChange={(e) => setV({ ...v, full_name: e.target.value })} autoComplete="off" /></Field>
          <Field label="Email" htmlFor="na-email" error={errors.email}><Input id="na-email" type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} autoComplete="off" /></Field>
          <RolePicker id="na-role" value={v.role} onChange={(role) => setV({ ...v, role })} />
        </form>
      </Dialog>
      <PasswordReveal password={reveal?.password ?? null} email={reveal?.email ?? ""} onClose={() => setReveal(null)} />
    </>
  );
}

type Pending = { kind: "deactivate" | "activate" | "reset" | "mfa" | "delete"; admin: Admin };

export function AdminList({ admins, me }: { admins: Admin[]; me: string }) {
  const router = useRouter();
  const [edit, setEdit] = useState<Admin | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [reveal, setReveal] = useState<{ password: string; email: string } | null>(null);
  const [busy, start] = useTransition();

  const run = () => {
    if (!pending) return;
    const { kind, admin } = pending;
    start(async () => {
      const r = kind === "reset" ? await resetAdminPassword(admin.id)
        : kind === "mfa" ? await removeAdminMfa(admin.id)
        : kind === "delete" ? await deleteAdmin(admin.id)
        : await setAdminActive(admin.id, kind === "activate");
      if (!r.ok) { toast.error(r.error); return; }
      setPending(null);
      if (kind === "reset" && r.data && "password" in r.data) setReveal({ password: (r.data as { password: string }).password, email: admin.email });
      else toast.success(r.message);
      router.refresh();
    });
  };

  const copy: Record<Pending["kind"], { title: string; body: string; cta: string; danger?: boolean }> = {
    deactivate: { title: "Remove access?", body: "They are signed out and cannot sign in until access is restored. Their history stays in the audit log.", cta: "Remove access", danger: true },
    activate: { title: "Restore access?", body: "They can sign in again with their existing password.", cta: "Restore access" },
    reset: { title: "Reset password?", body: "Their current password stops working. You will get a temporary password to share with them.", cta: "Reset password" },
    mfa: { title: "Remove their authenticator?", body: "Use this when they lose their phone. They set up a new authenticator at their next sign-in if it is required.", cta: "Remove authenticator", danger: true },
    delete: { title: "Delete this administrator?", body: "Their account is deleted permanently. Audit log entries keep their email. Removing access is usually enough.", cta: "Delete administrator", danger: true },
  };

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-steel">
            <tr className="border-b border-line"><th className="px-5 py-3 font-medium">Administrator</th><th className="px-3 py-3 font-medium">Role</th><th className="px-3 py-3 font-medium">Status</th><th className="px-3 py-3 font-medium">Last sign-in</th><th className="px-5 py-3" /></tr>
          </thead>
          <tbody className="divide-y divide-line/60">
            {admins.map((a) => (
              <tr key={a.id} className={a.is_active ? "" : "opacity-60"}>
                <td className="px-5 py-3"><p className="font-medium">{a.full_name}{a.id === me && <span className="ml-2 text-xs text-steel">(you)</span>}</p><p className="text-xs text-steel">{a.email}</p></td>
                <td className="px-3 py-3">{label(a.role)}</td>
                <td className="px-3 py-3">
                  <div className="flex flex-wrap gap-1.5">
                    {a.is_active ? <Badge tone="success">Active</Badge> : <Badge tone="danger">No access</Badge>}
                    {a.mfa && <Badge tone="info"><ShieldCheck className="size-3" aria-hidden /> 2-step</Badge>}
                    {a.must_change_password && a.is_active && <Badge tone="ember">Temporary password</Badge>}
                  </div>
                </td>
                <td className="px-3 py-3 text-mist">{a.last_login_at ? formatDateTime(a.last_login_at) : "Never"}</td>
                <td className="px-5 py-3">
                  {a.id !== me && (
                    <div className="flex flex-wrap justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setEdit(a)}>Edit</Button>
                      <Button size="sm" variant="ghost" onClick={() => setPending({ kind: "reset", admin: a })}>Reset password</Button>
                      {a.mfa && <Button size="sm" variant="ghost" onClick={() => setPending({ kind: "mfa", admin: a })}>Remove 2-step</Button>}
                      <Button size="sm" variant="ghost" onClick={() => setPending({ kind: a.is_active ? "deactivate" : "activate", admin: a })}>{a.is_active ? "Remove access" : "Restore access"}</Button>
                      {!a.is_active && <Button size="sm" variant="ghost" onClick={() => setPending({ kind: "delete", admin: a })}>Delete</Button>}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && <EditAdmin admin={edit} onClose={() => setEdit(null)} />}
      {pending && (
        <ConfirmDialog open onClose={() => setPending(null)} onConfirm={run} busy={busy} tone={copy[pending.kind].danger ? "danger" : "gold"}
          title={copy[pending.kind].title} confirmLabel={copy[pending.kind].cta}
          description={<><strong className="text-white">{pending.admin.full_name}</strong> ({pending.admin.email}). {copy[pending.kind].body}</>} />
      )}
      <PasswordReveal password={reveal?.password ?? null} email={reveal?.email ?? ""} onClose={() => setReveal(null)} />
    </>
  );
}

function EditAdmin({ admin, onClose }: { admin: Admin; onClose: () => void }) {
  const router = useRouter();
  const [v, setV] = useState({ full_name: admin.full_name, role: admin.role });
  const [busy, start] = useTransition();
  return (
    <Dialog open onClose={onClose} title={`Edit ${admin.full_name}`} description={admin.email}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={() => start(async () => {
        const r = await updateAdmin({ id: admin.id, ...v });
        if (r.ok) { toast.success(r.message); onClose(); router.refresh(); } else toast.error(r.error);
      })}>Save changes</Button></>}>
      <div className="space-y-4">
        <Field label="Full name" htmlFor="ea-name"><Input id="ea-name" value={v.full_name} onChange={(e) => setV({ ...v, full_name: e.target.value })} /></Field>
        <RolePicker id="ea-role" value={v.role} onChange={(role) => setV({ ...v, role })} />
      </div>
    </Dialog>
  );
}
