import Link from "next/link";
import { MapPin } from "lucide-react";
import { Badge, LiveDot, STATUS_TONE } from "@/components/ui/badge";
import { TeamCrest } from "@/components/public/team-crest";
import { formatDate, formatTime } from "@/lib/format";
import { label } from "@/lib/labels";
import type { PublicFixture } from "@/lib/types";

function score(runs: number | null, wkts: number | null, overs: number | null) {
  if (runs === null) return null;
  return `${runs}/${wkts ?? 0}${overs !== null ? ` (${overs})` : ""}`;
}

export function FixtureRow({ f, showResult = true }: { f: PublicFixture; showResult?: boolean }) {
  const a = score(f.team_a_runs, f.team_a_wickets, f.team_a_overs);
  const b = score(f.team_b_runs, f.team_b_wickets, f.team_b_overs);
  return (
    <article className="grid gap-4 rounded-2xl border border-line bg-night/50 p-5 md:grid-cols-[9rem_1fr_auto] md:items-center">
      <div>
        <p className="font-display text-2xl font-bold">Match {f.match_number}</p>
        <p className="text-sm text-steel">{f.stage}</p>
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <Side name={f.team_a_name} short={f.team_a_short} logo={f.team_a_logo} color={f.team_a_color} slug={f.team_a_slug} score={showResult ? a : null} winner={f.has_result && f.winner_team_id === f.team_a_id} />
        <span className="font-display text-lg font-bold text-steel">vs</span>
        <Side align="right" name={f.team_b_name} short={f.team_b_short} logo={f.team_b_logo} color={f.team_b_color} slug={f.team_b_slug} score={showResult ? b : null} winner={f.has_result && f.winner_team_id === f.team_b_id} />
      </div>
      <div className="text-sm md:text-right">
        {f.status === "live" ? (
          <Badge tone="ember"><LiveDot /> Live</Badge>
        ) : f.status !== "scheduled" ? (
          <Badge tone={STATUS_TONE[f.status]}>{label(f.status)}</Badge>
        ) : null}
        <p className="mt-1 text-mist">{formatDate(f.starts_at, { weekday: "short" })}, {formatTime(f.starts_at)}</p>
        <p className="flex items-center gap-1 text-steel md:justify-end">
          <MapPin className="size-3.5" aria-hidden /> {f.venue}
        </p>
      </div>
      {showResult && f.has_result && (
        <div className="border-t border-line pt-3 text-sm md:col-span-3">
          <p className="font-semibold text-gold-light">
            {f.summary || (f.result_type === "normal" ? `${f.winner_name} won` : label(f.result_type))}
          </p>
          {f.player_of_match_name && <p className="text-steel">Player of the Match: <span className="text-paper">{f.player_of_match_name}</span></p>}
          {f.highlights && <p className="mt-2 whitespace-pre-line text-mist">{f.highlights}</p>}
          {f.highlights_url && (
            <a href={f.highlights_url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-gold-light underline underline-offset-4">
              Watch highlights
            </a>
          )}
        </div>
      )}
    </article>
  );
}

function Side({ name, short, logo, color, slug, score, winner, align }: { name: string; short: string | null; logo: string | null; color: string | null; slug: string | null; score: string | null; winner: boolean; align?: "right" }) {
  const inner = (
    <span className={`flex items-center gap-3 ${align === "right" ? "flex-row-reverse text-right" : ""}`}>
      <TeamCrest name={name} shortName={short} logoPath={logo} primary={color} className="size-11 text-sm" />
      <span className="min-w-0">
        <span className={`block truncate font-semibold ${winner ? "text-gold-light" : ""}`}>{name}</span>
        {score && <span className="block font-display text-xl font-bold tabular">{score}</span>}
      </span>
    </span>
  );
  return slug ? <Link href={`/teams/${slug}`} className="min-w-0 hover:opacity-90">{inner}</Link> : <div className="min-w-0">{inner}</div>;
}
