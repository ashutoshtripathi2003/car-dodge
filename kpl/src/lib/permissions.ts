import type { AdminRole } from "./labels";
import type { Permission } from "./types";

// Mirrors public.role_permissions (the database is the source of truth; this
// is used only to describe roles in the UI).
export const ROLE_PERMISSIONS: Record<AdminRole, Permission[]> = {
  super_admin: [
    "manage_admins", "manage_settings", "view_audit", "view_players", "review_players", "export_players",
    "manage_teams", "manage_pool", "run_auction", "view_auction_reports", "reverse_sales", "manage_content",
  ],
  auction_admin: ["view_players", "manage_pool", "run_auction", "view_auction_reports"],
  registration_admin: ["view_players", "review_players", "export_players"],
  content_admin: ["manage_content"],
};

export const ROLE_DESCRIPTIONS: Record<AdminRole, string> = {
  super_admin: "Full access: administrators, settings, players, teams, auction, content and exports.",
  auction_admin: "Runs the auction room, manages the auction pool and views auction reports.",
  registration_admin: "Reviews registrations, verifies players and exports player data.",
  content_admin: "Publishes news, fixtures, results, gallery and website pages.",
};
