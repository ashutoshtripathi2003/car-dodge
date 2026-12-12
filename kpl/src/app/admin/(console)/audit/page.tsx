import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { buttonClass } from "@/components/ui/button";
import { describeAction } from "@/lib/audit-labels";
import { formatDateTime } from "@/lib/format";
import { AuditFilters, AuditDetails } from "./client";

export const metadata: Metadata = { title: "Audit log" };

const PAGE = 50;
const filterSchema = z.object({
  actor: z.uuid().optional().catch(undefined),
  area: z.string().regex(/^[a-z_]+$/).optional().catch(undefined),
  q: z.string().trim().max(80).optional().catch(undefined),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10000).catch(1),
});

const AREAS: Record<string, string> = {
  auth: "Sign-ins and security",
  admin: "Administrators",
  players: "Players",
  player: "Player records",
  registration: "Registrations",
  auction: "Auction",
  teams: "Teams",
  site_settings: "Settings",
  announcements: "News",
  fixtures: "Fixtures",
  match_results: "Results",
};

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin("view_audit");
  const raw = await searchParams;
  const f = filterSchema.parse(Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v || undefined])));
  const supabase = await createClient();

  let q = supabase.from("audit_logs").select("id, actor_id, actor_email, action, entity_type, entity_id, details, ip, created_at", { count: "estimated" });
  if (f.actor) q = q.eq("actor_id", f.actor);
  if (f.area) q = q.or(`action.like.${f.area}.%,entity_type.eq.${f.area}`);
  if (f.q) {
    const term = f.q.replace(/[%,()*\\]/g, " ").trim();
    if (term) q = q.or(`action.ilike.%${term}%,actor_email.ilike.%${term}%,entity_id.ilike.%${term}%`);
  }
  if (f.from) q = q.gte("created_at", `${f.from}T00:00:00+05:30`);
  if (f.to) q = q.lte("created_at", `${f.to}T23:59:59.999+05:30`);
  const { data: rows, count } = await q.order("created_at", { ascending: false }).order("id", { ascending: false }).range((f.page - 1) * PAGE, f.page * PAGE - 1);
  const { data: admins } = await supabase.from("admin_profiles").select("id, full_name").order("full_name");

  const link = (page: number) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...f, page })) if (v && !(k === "page" && v === 1)) p.set(k, String(v));
    return `/admin/audit${p.size ? `?${p}` : ""}`;
  };
  const total = count ?? 0;
  const names = new Map((admins ?? []).map((a) => [a.id, a.full_name]));

  return (
    <>
      <PageHeader title="Audit log" description="Every sign-in, change, export and auction action. Entries cannot be edited or deleted." />
      <AuditFilters admins={admins ?? []} areas={AREAS} initial={{ actor: f.actor ?? "", area: f.area ?? "", q: f.q ?? "", from: f.from ?? "", to: f.to ?? "" }} />
      <Panel className="mt-4">
        {!rows?.length ? (
          <EmptyState title="No entries match">Try a wider date range or clear the filters.</EmptyState>
        ) : (
          <ol className="divide-y divide-line/60">
            {rows.map((r) => (
              <li key={r.id} className="grid gap-x-4 gap-y-1 px-5 py-3 text-sm sm:grid-cols-[11rem_1fr_auto]">
                <time className="text-xs text-steel sm:pt-0.5" dateTime={r.created_at}>{formatDateTime(r.created_at)}</time>
                <div className="min-w-0">
                  <p><span className="font-medium">{describeAction(r.action)}</span>{r.entity_id && <span className="ml-2 font-mono text-xs text-steel">{r.entity_type} {r.entity_id.length > 12 ? `${r.entity_id.slice(0, 8)}…` : r.entity_id}</span>}</p>
                  <p className="text-xs text-steel">{r.actor_id ? (names.get(r.actor_id) ?? r.actor_email ?? "Former administrator") : (r.actor_email ?? "System or public visitor")}{r.ip ? `, from ${r.ip}` : ""}</p>
                </div>
                {r.details && Object.keys(r.details).length > 0 && <AuditDetails details={r.details} action={r.action} />}
              </li>
            ))}
          </ol>
        )}
      </Panel>
      {total > PAGE && (
        <nav className="mt-4 flex items-center justify-between text-sm text-mist" aria-label="Pages">
          <span>Page {f.page} of about {Math.ceil(total / PAGE)}</span>
          <div className="flex gap-2">
            {f.page > 1 && <Link className={buttonClass("ghost", "sm")} href={link(f.page - 1)}>Newer</Link>}
            {rows && rows.length === PAGE && <Link className={buttonClass("ghost", "sm")} href={link(f.page + 1)}>Older</Link>}
          </div>
        </nav>
      )}
    </>
  );
}
