import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Crown, Users } from "lucide-react";
import { TeamCrest } from "@/components/public/team-crest";
import { PlayerAvatar } from "@/components/public/player-avatar";
import { EmptyState } from "@/components/ui/misc";
import { getAuctionSettingsPublic, getFixtures, getPointsTable, getSquad, getTeam } from "@/lib/public-data";
import { formatDateTime, formatMoney } from "@/lib/format";
import { label, PLAYING_ROLES, type PlayingRole } from "@/lib/labels";
import { signPaths } from "@/lib/storage";

export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const team = await getTeam((await params).slug);
  return { title: team?.name ?? "Team" };
}

export default async function TeamPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const team = await getTeam(slug);
  if (!team) notFound();
  const [squad, auction, points, fixtures] = await Promise.all([getSquad(team.id), getAuctionSettingsPublic(), getPointsTable(), getFixtures()]);
  const photos = await signPaths("player-photos", squad.map((p) => p.photo_path), 86400);
  const standing = points.findIndex((p) => p.team_id === team.id);
  const row = points[standing];
  const captain = squad.find((p) => p.is_captain);
  const teamFixtures = fixtures.filter((f) => f.team_a_id === team.id || f.team_b_id === team.id);
  const symbol = auction?.currency_symbol;

  return (
    <>
      <div className="relative overflow-hidden border-b border-line pt-18" style={{ background: `linear-gradient(120deg, ${team.secondary_color} 0%, #04060c 70%)` }}>
        <div className="absolute inset-y-0 right-0 w-1/2 opacity-30" style={{ background: `radial-gradient(60% 80% at 80% 30%, ${team.primary_color}, transparent)` }} aria-hidden />
        <div className="relative mx-auto flex max-w-7xl flex-col gap-8 px-4 py-14 sm:flex-row sm:items-center sm:px-6 sm:py-20">
          <TeamCrest name={team.name} shortName={team.short_name} logoPath={team.logo_path} primary={team.primary_color} secondary={team.secondary_color} className="size-32 text-4xl" />
          <div>
            <h1 className="font-display text-6xl font-black leading-[0.9] sm:text-8xl">{team.name}</h1>
            {team.owner_name && <p className="mt-3 text-mist">Owned by {team.owner_name}</p>}
            {team.description && <p className="mt-3 max-w-2xl text-mist">{team.description}</p>}
          </div>
        </div>
        <div className="relative border-t border-white/10 bg-ink/40">
          <dl className="mx-auto grid max-w-7xl grid-cols-2 gap-6 px-4 py-6 sm:grid-cols-4 sm:px-6">
            <Stat k="Squad" v={`${team.squad_size} players`} />
            <Stat k="Captain" v={captain?.full_name ?? "To be named"} />
            <Stat k="Standing" v={row && row.played > 0 ? `#${standing + 1}, ${row.points} points` : "Season not started"} />
            {team.initial_purse !== null && team.purse_spent !== null ? (
              <Stat k="Purse remaining" v={formatMoney(Number(team.initial_purse) - Number(team.purse_spent), symbol)} />
            ) : (
              <Stat k="Record" v={row ? `${row.won}W ${row.lost}L` : "—"} />
            )}
          </dl>
        </div>
      </div>

      <div className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6">
        <h2 className="font-display text-5xl font-extrabold">Squad</h2>
        {squad.length === 0 ? (
          <EmptyState icon={<Users />} title="Squad to be built">
            Players join this squad at the KPL 2027 player auction.
          </EmptyState>
        ) : (
          <div className="mt-8 space-y-10">
            {[...PLAYING_ROLES, null].map((role) => {
              const players = squad.filter((p) => (role ? p.playing_role === role : !PLAYING_ROLES.includes(p.playing_role as PlayingRole)));
              if (!players.length) return null;
              return (
                <section key={role ?? "other"}>
                  <h3 className="mb-4 text-sm font-semibold text-steel">
                    {role ? `${label(role)}s` : "Players"} <span className="text-mist">({players.length})</span>
                  </h3>
                  <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {players.map((p) => (
                      <li key={p.player_id} className="flex items-center gap-4 rounded-2xl border border-line bg-night/60 p-4">
                        <PlayerAvatar name={p.full_name} url={p.photo_path ? photos[p.photo_path] : null} className="size-16" />
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 truncate font-semibold">
                            {p.full_name}
                            {p.is_captain && <Crown className="size-4 text-gold" aria-label="Captain" />}
                          </p>
                          {p.batting_style && <p className="text-sm text-steel">{label(p.batting_style)} bat</p>}
                          {p.bowling_style && <p className="text-sm text-steel">{label(p.bowling_style)}</p>}
                          {p.price !== null && p.acquisition === "auction" && (
                            <p className="mt-1 font-display text-lg font-bold text-gold-light tabular">{formatMoney(p.price, symbol)}</p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}

        {teamFixtures.length > 0 && (
          <section className="mt-16">
            <h2 className="font-display text-5xl font-extrabold">Matches</h2>
            <ul className="mt-6 divide-y divide-line border-y border-line">
              {teamFixtures.map((f) => {
                const opp = f.team_a_id === team.id ? f.team_b_name : f.team_a_name;
                const won = f.has_result && f.winner_team_id === team.id;
                return (
                  <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                    <span>
                      <span className="text-sm text-steel">Match {f.match_number} </span>
                      <span className="font-semibold">vs {opp}</span>
                    </span>
                    <span className="text-sm text-mist">
                      {f.has_result ? (f.result_type === "normal" ? (won ? "Won" : "Lost") : label(f.result_type)) : formatDateTime(f.starts_at)}
                    </span>
                  </li>
                );
              })}
            </ul>
            <Link href="/fixtures" className="mt-4 inline-block text-sm text-gold-light hover:underline">
              Full fixture list
            </Link>
          </section>
        )}
      </div>
    </>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-xs text-steel">{k}</dt>
      <dd className="mt-1 font-display text-2xl font-bold">{v}</dd>
    </div>
  );
}
