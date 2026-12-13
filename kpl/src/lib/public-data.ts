import "server-only";
import { cache } from "react";
import { createPublicClient } from "@/lib/supabase/public";
import { isSupabaseConfigured, publicStorageUrl } from "@/lib/env";
import type { Announcement, AuctionSettings, PublicFixture, SitePage, SiteSettings, Sponsor } from "@/lib/types";

// Data for public pages. Failures degrade to empty states instead of breaking
// the website; they are logged on the server.
async function safe<T>(label: string, fn: () => PromiseLike<{ data: T | null; error: { message: string } | null }>, fallback: T): Promise<T> {
  if (!isSupabaseConfigured()) return fallback;
  try {
    const { data, error } = await fn();
    if (error) {
      console.error(`[public-data] ${label}:`, error.message);
      return fallback;
    }
    return (data ?? fallback) as T;
  } catch (e) {
    console.error(`[public-data] ${label}:`, e);
    return fallback;
  }
}

export const DEFAULT_SETTINGS: SiteSettings = {
  tournament_name: "Krishnadham Premier League",
  short_name: "KPL",
  season: "2027",
  tournament_starts_at: "2027-01-23T03:30:00Z",
  hero_headline: "THE GAME BEGINS HERE.",
  hero_subtext: "Krishnadham Premier League 2027 — Where passion meets competition.",
  hero_image_path: null,
  logo_path: null,
  venue: "Krishnadham Cricket Ground",
  city: "Krishnadham",
  contact_email: null,
  contact_phone: null,
  contact_address: null,
  social_links: {},
  registration_open: true,
  registration_deadline: null,
  registration_prefix: "KPL27",
  min_age: null,
  max_age: null,
  require_gender: false,
  require_address: false,
  require_id_document: false,
  registration_fee: 350,
  upi_id: null,
  upi_payee_name: null,
  payment_qr_path: null,
  max_teams: 4,
  auction_date: null,
  auction_venue: null,
  publish_auction_results: false,
  show_auction_prices: true,
  overs_per_innings: 10,
  points_for_win: 2,
  points_for_tie: 1,
  points_for_no_result: 1,
  updated_at: new Date(0).toISOString(),
};

export const getSiteSettings = cache(async () =>
  safe<SiteSettings>("site_settings", () => createPublicClient().from("site_settings").select("*").maybeSingle(), DEFAULT_SETTINGS),
);

export const getAuctionSettingsPublic = cache(async () =>
  safe<AuctionSettings | null>("auction_settings", () => createPublicClient().from("auction_settings").select("*").maybeSingle(), null),
);

export function registrationIsOpen(s: SiteSettings) {
  return s.registration_open && (!s.registration_deadline || new Date(s.registration_deadline) > new Date());
}

export const getPage = cache(async (key: string) =>
  safe<SitePage | null>(`page:${key}`, () => createPublicClient().from("site_pages").select("*").eq("key", key).maybeSingle(), null),
);

export const getFaqs = cache(async () =>
  safe<{ id: string; question: string; answer: string }[]>(
    "faqs",
    () => createPublicClient().from("faqs").select("id, question, answer").order("sort_order"),
    [],
  ),
);

export const getAnnouncements = cache(async (limit = 20, category?: string) =>
  safe<Announcement[]>(
    "announcements",
    () => {
      let q = createPublicClient()
        .from("announcements")
        .select("*")
        .order("is_pinned", { ascending: false })
        .order("published_at", { ascending: false })
        .limit(limit);
      if (category) q = q.eq("category", category);
      return q;
    },
    [],
  ),
);

export const getAnnouncement = cache(async (slug: string) =>
  safe<Announcement | null>("announcement", () => createPublicClient().from("announcements").select("*").eq("slug", slug).maybeSingle(), null),
);

export interface PublicTeam {
  id: string;
  name: string;
  short_name: string;
  slug: string;
  logo_path: string | null;
  primary_color: string;
  secondary_color: string;
  owner_name: string | null;
  description: string | null;
  captain_player_id: string | null;
  squad_size: number;
  initial_purse: number | null;
  purse_spent: number | null;
}

export const getTeams = cache(async () =>
  safe<PublicTeam[]>("teams", () => createPublicClient().from("public_teams").select("*").order("sort_order").order("name"), []),
);

export const getTeam = cache(async (slug: string) =>
  safe<PublicTeam | null>("team", () => createPublicClient().from("public_teams").select("*").eq("slug", slug).maybeSingle(), null),
);

export interface PublicSquadPlayer {
  team_id: string;
  player_id: string;
  full_name: string;
  playing_role: string | null;
  batting_style: string | null;
  bowling_style: string | null;
  photo_path: string | null;
  is_captain: boolean;
  acquisition: string;
  price: number | null;
  category: string | null;
}

export const getSquad = cache(async (teamId: string) =>
  safe<PublicSquadPlayer[]>(
    "squad",
    () => createPublicClient().from("public_squads").select("*").eq("team_id", teamId).order("is_captain", { ascending: false }).order("full_name"),
    [],
  ),
);

export const getFixtures = cache(async () =>
  safe<PublicFixture[]>("fixtures", () => createPublicClient().from("public_fixtures").select("*").order("starts_at"), []),
);

export interface PointsRow {
  team_id: string;
  name: string;
  short_name: string;
  slug: string;
  logo_path: string | null;
  primary_color: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  no_result: number;
  points: number;
  net_run_rate: number;
}

export const getPointsTable = cache(async () =>
  safe<PointsRow[]>("points", () => createPublicClient().from("public_points_table").select("*"), []),
);

export const getSponsors = cache(async () =>
  safe<Sponsor[]>("sponsors", () => createPublicClient().from("sponsors").select("*").eq("is_active", true).order("sort_order"), []),
);

export const getPublicStats = cache(async () =>
  safe<{ registrations: number; approved: number; teams: number; matches: number; completed_matches: number }>(
    "stats",
    () => createPublicClient().rpc("public_stats"),
    { registrations: 0, approved: 0, teams: 0, matches: 0, completed_matches: 0 },
  ),
);

export interface AuctionResultRow {
  lot_id: string;
  auction_name: string;
  status: "sold" | "unsold";
  full_name: string;
  playing_role: string;
  photo_path: string | null;
  category: string | null;
  team_name: string | null;
  team_slug: string | null;
  team_color: string | null;
  sold_price: number | null;
  base_price: number | null;
  sold_at: string | null;
}

export const getAuctionResults = cache(async () =>
  safe<AuctionResultRow[]>(
    "auction_results",
    () => createPublicClient().from("public_auction_results").select("*").order("sold_at", { ascending: false, nullsFirst: false }),
    [],
  ),
);

export const getAlbums = cache(async () =>
  safe<{ id: string; title: string; slug: string; category: string; description: string | null; cover_path: string | null; event_date: string | null }[]>(
    "albums",
    () => createPublicClient().from("gallery_albums").select("*").order("sort_order").order("event_date", { ascending: false }),
    [],
  ),
);

export const getAlbum = cache(async (slug: string) =>
  safe<{
    id: string;
    title: string;
    slug: string;
    category: string;
    description: string | null;
    event_date: string | null;
    gallery_items: { id: string; kind: "image" | "video"; file_path: string | null; video_url: string | null; caption: string | null; sort_order: number }[];
  } | null>(
    "album",
    () => createPublicClient().from("gallery_albums").select("*, gallery_items(*)").eq("slug", slug).maybeSingle(),
    null,
  ),
);

export interface LiveAuctionRow {
  auction_id: string;
  auction_name: string;
  status: "live" | "paused";
  timer_ends_at: string | null;
  full_name: string | null;
  playing_role: string | null;
  batting_style: string | null;
  bowling_style: string | null;
  photo_path: string | null;
  category: string | null;
  base_price: number | null;
  current_bid: number | null;
  leading_team: string | null;
  leading_color: string | null;
  bid_count: number | null;
}

export async function getLiveAuction() {
  return safe<LiveAuctionRow | null>("live_auction", () => createPublicClient().from("public_live_auction").select("*").maybeSingle(), null);
}

/** Address of the uploaded league logo, or null to use the built-in crest. */
export async function getLogoUrl() {
  return publicStorageUrl((await getSiteSettings()).logo_path);
}
