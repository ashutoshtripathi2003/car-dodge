import type { Metadata } from "next";
import Link from "next/link";
import { Gavel, IndianRupee, Download, Upload, UserPlus, Megaphone, CalendarPlus, Shield, ClipboardCheck } from "lucide-react";
import { requireAdmin, can } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Panel, PanelHeader, PageHeader, EmptyState } from "@/components/ui/misc";
import { buttonClass } from "@/components/ui/button";
import { LiveDot } from "@/components/ui/badge";
import { Stat } from "@/components/admin/stat";
import { PurseChart, RegistrationsChart, VIZ } from "@/components/admin/charts";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { label, PLAYING_ROLES } from "@/lib/labels";
import { describeAction } from "@/lib/audit-labels";

export const metadata: Metadata = { title: "Dashboard" };

interface Stats {
  players: Record<"total" | "submitted" | "under_review" | "approved" | "rejected" | "incomplete" | "eligible" | "archived" | "last_7_days", number>;
  roles: Record<string, number>;
  daily: { day: string; count: number }[];
  teams: { name: string; short_name: string; color: string; initial_purse: number; spent: number; players: number }[];
  lots: { total: number; queued: number; sold: number; unsold: number; withdrawn: number; spent: number };
  categories: { name: string; color: string; count: number }[];
  running_auction: { id: string; name: string; status: string } | null;
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const ctx = await requireAdmin();
  const { denied } = await searchParams;
  const supabase = await createClient();
  const [{ data: stats }, { data: auctionSettings }, { data: activity }, { count: unpaid }] = await Promise.all([
    supabase.rpc("admin_dashboard_stats"),
    supabase.from("auction_settings").select("currency_symbol").maybeSingle(),
    can(ctx, "view_audit")
      ? supabase.from("audit_logs").select("id, actor_email, action, entity_type, created_at").order("created_at", { ascending: false }).limit(8)
      : Promise.resolve({ data: null }),
    can(ctx, "view_players")
      ? supabase.from("players").select("id", { count: "exact", head: true }).eq("payment_status", "pending").eq("is_archived", false)
      : Promise.resolve({ count: 0 }),
  ]);
  const s = stats as Stats | null;
  const sym = auctionSettings?.currency_symbol ?? "₹";
  if (!s) return <EmptyState title="The dashboard could not load">Refresh the page. If this continues, check the database connection.</EmptyState>;

  // Fill missing days so the chart shows an honest 30-day window.
  const byDay = new Map(s.daily.map((d) => [d.day, d.count]));
  const days = lastDays(30).map((d) => {
    const key = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
    return { day: key, label: formatDate(key, { day: "numeric", month: "short", year: undefined }), count: byDay.get(key) ?? 0 };
  });
  const roleMax = Math.max(1, ...Object.values(s.roles));
  const pending = s.players.submitted + s.players.under_review;
  const firstName = ctx.profile.full_name.split(" ")[0];

  const actions = [
    can(ctx, "review_players") && { href: "/admin/players?status=submitted", label: "Review new registrations", icon: ClipboardCheck },
    can(ctx, "review_players") && { href: "/admin/players/payments", label: "Check payments", icon: IndianRupee },
    can(ctx, "review_players") && { href: "/admin/players/new", label: "Add a player", icon: UserPlus },
    can(ctx, "review_players") && { href: "/admin/players/import", label: "Import players", icon: Upload },
    can(ctx, "export_players") && { href: "/admin/players#export", label: "Export player data", icon: Download },
    can(ctx, "manage_pool") && { href: "/admin/auction", label: "Prepare the auction pool", icon: Gavel },
    can(ctx, "manage_teams") && { href: "/admin/teams", label: "Manage teams", icon: Shield },
    can(ctx, "manage_content") && { href: "/admin/news/new", label: "Publish an update", icon: Megaphone },
    can(ctx, "manage_content") && { href: "/admin/fixtures", label: "Add a fixture", icon: CalendarPlus },
  ].filter(Boolean) as { href: string; label: string; icon: typeof Gavel }[];

  return (
    <>
      <PageHeader title={`Welcome back, ${firstName}`} description={`${label(ctx.profile.role)}. Here's where the season stands today.`} />
      {denied && (
        <p role="alert" className="mb-6 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
          Your role doesn’t include access to that page. Ask a Super Admin if you need it.
        </p>
      )}
      {s.running_auction && (can(ctx, "run_auction") || can(ctx, "manage_pool")) && (
        <Link href={`/admin/auction/room/${s.running_auction.id}`} className="mb-6 flex items-center justify-between gap-4 rounded-xl border border-ember/50 bg-ember/10 px-5 py-4 hover:bg-ember/15">
          <span className="flex items-center gap-3 font-semibold">
            <LiveDot /> {s.running_auction.name} is {s.running_auction.status === "paused" ? "paused" : "live"}
          </span>
          <span className="text-sm text-ember">Open the auction room</span>
        </Link>
      )}

      {can(ctx, "view_players") && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <Stat label="Registrations" value={s.players.total} note={`${s.players.last_7_days} in the last 7 days`} href="/admin/players" />
          <Stat label="Awaiting review" value={pending} note={`${s.players.incomplete} marked incomplete`} href="/admin/players?status=submitted" accent={pending > 0} />
          <Stat label="Payments to check" value={unpaid ?? 0} note="UPI references to match" href="/admin/players/payments" accent={(unpaid ?? 0) > 0} />
          <Stat label="Approved" value={s.players.approved} note={`${s.players.rejected} rejected`} href="/admin/players?status=approved" />
          <Stat label="Auction eligible" value={s.players.eligible} note={`${s.lots.total} in auction pools`} href="/admin/players?eligible=1" />
        </div>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        {can(ctx, "view_players") && (
          <Panel className="xl:col-span-2">
            <PanelHeader title="Registrations per day" description="Last 30 days, India Standard Time" />
            <div className="p-5">
              <RegistrationsChart data={days} />
            </div>
          </Panel>
        )}
        {can(ctx, "view_players") && (
          <Panel>
            <PanelHeader title="Players by role" description="Excluding archived records" />
            <ul className="space-y-4 p-5">
              {[...PLAYING_ROLES, ...(s.roles.not_given ? ["not_given" as const] : [])].map((r) => {
                const n = s.roles[r] ?? 0;
                return (
                  <li key={r}>
                    <div className="flex justify-between text-sm">
                      <span className="text-mist">{r === "not_given" ? "Role not given" : label(r)}</span>
                      <span className="font-semibold tabular">{n}</span>
                    </div>
                    <div className="mt-1.5 h-2 rounded-full bg-white/5">
                      <div className="h-2 rounded-full" style={{ width: `${(n / roleMax) * 100}%`, background: VIZ.primary }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </Panel>
        )}

        {s.teams.length > 0 && (can(ctx, "manage_teams") || can(ctx, "view_auction_reports") || can(ctx, "run_auction")) && (
          <Panel className="xl:col-span-2">
            <PanelHeader title="Team purses" description={`${formatMoney(s.lots.spent, sym)} spent across ${s.lots.sold} signings`} />
            <div className="p-5">
              <PurseChart currency={sym} data={s.teams.map((t) => ({ name: t.short_name, spent: t.spent, remaining: t.initial_purse - t.spent }))} />
            </div>
          </Panel>
        )}
        {s.lots.total > 0 && (can(ctx, "view_auction_reports") || can(ctx, "manage_pool")) && (
          <Panel>
            <PanelHeader title="Auction progress" />
            <dl className="grid grid-cols-2 gap-4 p-5 text-sm">
              {(["queued", "sold", "unsold", "withdrawn"] as const).map((k) => (
                <div key={k}>
                  <dt className="text-steel">{label(k)}</dt>
                  <dd className="font-display text-3xl font-bold tabular">{s.lots[k]}</dd>
                </div>
              ))}
            </dl>
          </Panel>
        )}

        {actions.length > 0 && (
          <Panel>
            <PanelHeader title="Quick actions" />
            <ul className="grid gap-1 p-3">
              {actions.map((a) => (
                <li key={a.href}>
                  <Link href={a.href} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-mist hover:bg-white/5 hover:text-paper">
                    <a.icon className="size-4 text-gold" aria-hidden /> {a.label}
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        {activity && (
          <Panel className="xl:col-span-2">
            <PanelHeader title="Recent activity" actions={<Link href="/admin/audit" className={buttonClass("ghost", "sm")}>Open audit log</Link>} />
            {activity.length ? (
              <ul className="divide-y divide-line">
                {activity.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-3 text-sm">
                    <span>
                      <span className="font-medium text-paper">{describeAction(a.action)}</span>
                      <span className="text-steel"> by {a.actor_email ?? "system"}</span>
                    </span>
                    <time className="text-xs text-steel" dateTime={a.created_at}>{formatDateTime(a.created_at)}</time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-6 text-sm text-steel">No activity recorded yet.</p>
            )}
          </Panel>
        )}
      </div>
    </>
  );
}

/** The last n calendar days, oldest first. */
function lastDays(n: number) {
  const now = Date.now();
  return Array.from({ length: n }, (_, i) => new Date(now - (n - 1 - i) * 86400000));
}
