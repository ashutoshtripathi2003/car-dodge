import type {
  AdminRole, AnnouncementCategory, AuctionStatus, BattingStyle, BowlingStyle, DocumentType, FixtureStatus, Gender,
  LotStatus, PaymentStatus, PlayingRole, RegistrationStatus, ResultType, SkillLevel, SponsorTier, TshirtSize,
} from "./labels";

export type Permission =
  | "manage_admins" | "manage_settings" | "view_audit" | "view_players" | "review_players" | "export_players"
  | "manage_teams" | "manage_pool" | "run_auction" | "view_auction_reports" | "reverse_sales" | "manage_content";

export interface AdminProfile {
  id: string;
  email: string;
  full_name: string;
  role: AdminRole;
  is_active: boolean;
  must_change_password: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface SiteSettings {
  tournament_name: string;
  short_name: string;
  season: string;
  tournament_starts_at: string;
  hero_headline: string;
  hero_subtext: string;
  hero_image_path: string | null;
  logo_path: string | null;
  venue: string;
  city: string;
  contact_email: string | null;
  contact_phone: string | null;
  contact_address: string | null;
  social_links: Record<string, string>;
  registration_open: boolean;
  registration_deadline: string | null;
  registration_prefix: string;
  min_age: number | null;
  max_age: number | null;
  require_gender: boolean;
  require_address: boolean;
  require_id_document: boolean;
  registration_fee: number;
  upi_id: string | null;
  upi_payee_name: string | null;
  payment_qr_path: string | null;
  max_teams: number;
  auction_date: string | null;
  auction_venue: string | null;
  publish_auction_results: boolean;
  show_auction_prices: boolean;
  overs_per_innings: number;
  points_for_win: number;
  points_for_tie: number;
  points_for_no_result: number;
  updated_at: string;
}

export interface AuctionSettings {
  currency_symbol: string;
  default_purse: number;
  min_squad_size: number;
  max_squad_size: number;
  default_base_price: number;
  bid_increment_rules: { from: number; increment: number }[];
  lot_timer_seconds: number;
  bid_timer_seconds: number;
  block_bids_after_timer: boolean;
  allow_jump_bids: boolean;
  reserve_per_open_slot: number;
  updated_at: string;
}

export interface Player {
  id: string;
  registration_id: string;
  full_name: string;
  flat_number: string | null;
  jersey_name: string | null;
  tshirt_size: TshirtSize | null;
  payment_status: PaymentStatus;
  payment_utr: string | null;
  payment_amount: number | null;
  payment_proof_path: string | null;
  payment_note: string | null;
  payment_verified_at: string | null;
  // Optional details from the earlier, longer form or added by an administrator.
  date_of_birth: string | null;
  gender: Gender | null;
  mobile: string | null;
  whatsapp: string | null;
  email: string | null;
  city: string | null;
  address: string | null;
  playing_role: PlayingRole | null;
  batting_style: BattingStyle | null;
  bowling_style: BowlingStyle | null;
  experience_years: number | null;
  experience_summary: string | null;
  previous_tournaments: string | null;
  achievements: string | null;
  preferred_position: string | null;
  skill_level: SkillLevel;
  photo_path: string | null;
  action_photo_path: string | null;
  status: RegistrationStatus;
  status_reason: string | null;
  auction_eligible: boolean;
  is_archived: boolean;
  source: "web" | "admin" | "import";
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlayerDocument {
  id: string;
  player_id: string;
  doc_type: DocumentType;
  file_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

export interface Team {
  id: string;
  name: string;
  short_name: string;
  slug: string;
  logo_path: string | null;
  primary_color: string;
  secondary_color: string;
  owner_name: string | null;
  representative_name: string | null;
  description: string | null;
  initial_purse: number;
  purse_spent: number;
  players_bought: number;
  max_squad_size: number | null;
  captain_player_id: string | null;
  is_active: boolean;
  sort_order: number;
}

export interface Category {
  id: string;
  name: string;
  description: string | null;
  base_price: number;
  max_per_team: number | null;
  color: string;
  sort_order: number;
}

export interface Auction {
  id: string;
  name: string;
  status: AuctionStatus;
  scheduled_at: string | null;
  current_lot_id: string | null;
  timer_ends_at: string | null;
  paused_remaining_ms: number | null;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
}

export interface AuctionLot {
  id: string;
  auction_id: string;
  player_id: string;
  category_id: string | null;
  base_price: number;
  sequence: number;
  status: LotStatus;
  round: number;
  current_bid: number | null;
  current_team_id: string | null;
  bid_count: number;
  sold_price: number | null;
  sold_team_id: string | null;
  sold_at: string | null;
  notes: string | null;
}

export interface AuctionState {
  server_time: string;
  auction: Auction;
  settings: AuctionSettings;
  current: null | {
    lot: AuctionLot;
    min_next_bid: number;
    increment: number;
    category: Category | null;
    player: {
      id: string;
      registration_id: string;
      full_name: string;
      age: number;
      city: string;
      playing_role: PlayingRole;
      batting_style: BattingStyle;
      bowling_style: BowlingStyle;
      experience_years: number | null;
      experience_summary: string | null;
      previous_tournaments: string | null;
      achievements: string | null;
      skill_level: SkillLevel;
      photo_path: string | null;
      action_photo_path: string | null;
    };
    bids: {
      id: number;
      amount: number;
      team_id: string;
      created_at: string;
      is_cancelled: boolean;
      cancel_reason: string | null;
      team_name: string;
      short_name: string;
      primary_color: string;
    }[];
  };
  teams: {
    id: string;
    name: string;
    short_name: string;
    logo_path: string | null;
    primary_color: string;
    secondary_color: string;
    initial_purse: number;
    purse_spent: number;
    purse_remaining: number;
    max_bid: number;
    players_bought: number;
    squad_limit: number;
  }[];
  counts: { total: number; queued: number; live: number; sold: number; unsold: number; withdrawn: number; total_spent: number };
  upcoming: { id: string; sequence: number; base_price: number; full_name: string; registration_id: string; playing_role: PlayingRole; category: string | null }[];
  events: { id: number; event_type: string; message: string; data: Record<string, unknown>; created_at: string }[];
}

export interface PublicFixture {
  id: string;
  match_number: number;
  stage: string;
  starts_at: string;
  venue: string;
  status: FixtureStatus;
  notes: string | null;
  team_a_id: string | null;
  team_a_name: string;
  team_a_short: string | null;
  team_a_logo: string | null;
  team_a_color: string | null;
  team_a_slug: string | null;
  team_b_id: string | null;
  team_b_name: string;
  team_b_short: string | null;
  team_b_logo: string | null;
  team_b_color: string | null;
  team_b_slug: string | null;
  result_type: ResultType | null;
  winner_team_id: string | null;
  winner_name: string | null;
  team_a_runs: number | null;
  team_a_wickets: number | null;
  team_a_overs: number | null;
  team_b_runs: number | null;
  team_b_wickets: number | null;
  team_b_overs: number | null;
  summary: string | null;
  player_of_match_name: string | null;
  highlights: string | null;
  highlights_url: string | null;
  has_result: boolean;
}

export interface Announcement {
  id: string;
  title: string;
  slug: string;
  category: AnnouncementCategory;
  excerpt: string | null;
  body: string;
  cover_path: string | null;
  is_pinned: boolean;
  is_published: boolean;
  published_at: string | null;
  created_at: string;
}

export interface Sponsor {
  id: string;
  name: string;
  tier: SponsorTier;
  logo_path: string | null;
  website_url: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface SitePage {
  key: string;
  title: string;
  subtitle: string | null;
  body: string;
  sort_order: number;
  updated_at: string;
}
