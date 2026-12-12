import type { Permission } from "@/lib/types";

export interface NavItem {
  href: string;
  label: string;
  icon: string;
  any?: Permission[];
}
export interface NavGroup {
  title: string;
  items: NavItem[];
}

// Navigation is filtered by permission on the server; every page and action
// checks permissions again, and the database enforces them through RLS.
export const ADMIN_NAV: NavGroup[] = [
  { title: "Overview", items: [{ href: "/admin", label: "Dashboard", icon: "gauge" }] },
  {
    title: "Players",
    items: [
      { href: "/admin/players", label: "Player database", icon: "users", any: ["view_players"] },
      { href: "/admin/players/new", label: "Add player", icon: "user-plus", any: ["review_players"] },
      { href: "/admin/players/import", label: "Import players", icon: "upload", any: ["review_players"] },
    ],
  },
  {
    title: "Auction",
    items: [
      { href: "/admin/auction", label: "Auctions and pool", icon: "gavel", any: ["manage_pool", "run_auction"] },
      { href: "/admin/auction/reports", label: "Auction reports", icon: "chart", any: ["view_auction_reports"] },
      { href: "/admin/teams", label: "Teams", icon: "shield", any: ["manage_teams"] },
    ],
  },
  {
    title: "Tournament",
    items: [
      { href: "/admin/fixtures", label: "Fixtures and results", icon: "calendar", any: ["manage_content"] },
      { href: "/admin/news", label: "News and updates", icon: "megaphone", any: ["manage_content"] },
      { href: "/admin/pages", label: "Website pages", icon: "file", any: ["manage_content"] },
      { href: "/admin/gallery", label: "Gallery", icon: "image", any: ["manage_content"] },
      { href: "/admin/sponsors", label: "Sponsors", icon: "star", any: ["manage_content"] },
      { href: "/admin/messages", label: "Messages", icon: "inbox", any: ["manage_content"] },
    ],
  },
  {
    title: "Administration",
    items: [
      { href: "/admin/settings", label: "Settings", icon: "settings", any: ["manage_settings", "manage_content"] },
      { href: "/admin/users", label: "Administrators", icon: "key", any: ["manage_admins"] },
      { href: "/admin/audit", label: "Audit log", icon: "scroll", any: ["view_audit"] },
    ],
  },
];

export function navFor(perms: Permission[]): NavGroup[] {
  return ADMIN_NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.any || i.any.some((p) => perms.includes(p))) })).filter(
    (g) => g.items.length,
  );
}
