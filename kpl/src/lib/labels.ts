// Display labels for database enums. Shared by server and client code.
export const PLAYING_ROLES = ["batsman", "bowler", "all_rounder", "wicketkeeper"] as const;
export const BATTING_STYLES = ["right_handed", "left_handed"] as const;
export const BOWLING_STYLES = [
  "right_arm_fast", "left_arm_fast", "right_arm_medium", "left_arm_medium",
  "right_arm_spin", "left_arm_spin", "does_not_bowl",
] as const;
export const SKILL_LEVELS = ["beginner", "intermediate", "advanced", "professional"] as const;
export const GENDERS = ["male", "female", "other"] as const;
export const REGISTRATION_STATUSES = ["submitted", "under_review", "approved", "rejected", "incomplete"] as const;
export const LOT_STATUSES = ["queued", "live", "sold", "unsold", "withdrawn"] as const;
export const AUCTION_STATUSES = ["scheduled", "live", "paused", "completed"] as const;
export const FIXTURE_STATUSES = ["scheduled", "live", "completed", "abandoned", "postponed"] as const;
export const RESULT_TYPES = ["normal", "tie", "no_result"] as const;
export const ANNOUNCEMENT_CATEGORIES = ["general", "registration", "auction", "match_day", "notice"] as const;
export const SPONSOR_TIERS = ["title", "powered_by", "associate", "partner"] as const;
export const DOCUMENT_TYPES = ["certificate", "identity", "other"] as const;
export const TSHIRT_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "3XL", "4XL", "5XL"] as const;
export const PAYMENT_STATUSES = ["pending", "verified", "rejected", "offline"] as const;
export const ADMIN_ROLES = ["super_admin", "auction_admin", "registration_admin", "content_admin"] as const;

export type PlayingRole = (typeof PLAYING_ROLES)[number];
export type BattingStyle = (typeof BATTING_STYLES)[number];
export type BowlingStyle = (typeof BOWLING_STYLES)[number];
export type SkillLevel = (typeof SKILL_LEVELS)[number];
export type Gender = (typeof GENDERS)[number];
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];
export type LotStatus = (typeof LOT_STATUSES)[number];
export type AuctionStatus = (typeof AUCTION_STATUSES)[number];
export type FixtureStatus = (typeof FIXTURE_STATUSES)[number];
export type ResultType = (typeof RESULT_TYPES)[number];
export type AnnouncementCategory = (typeof ANNOUNCEMENT_CATEGORIES)[number];
export type SponsorTier = (typeof SPONSOR_TIERS)[number];
export type DocumentType = (typeof DOCUMENT_TYPES)[number];
export type TshirtSize = (typeof TSHIRT_SIZES)[number];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const LABELS: Record<string, string> = {
  batsman: "Batsman",
  bowler: "Bowler",
  all_rounder: "All-rounder",
  wicketkeeper: "Wicketkeeper",
  right_handed: "Right-handed",
  left_handed: "Left-handed",
  right_arm_fast: "Right-arm fast",
  left_arm_fast: "Left-arm fast",
  right_arm_medium: "Right-arm medium",
  left_arm_medium: "Left-arm medium",
  right_arm_spin: "Right-arm spin",
  left_arm_spin: "Left-arm spin",
  does_not_bowl: "Does not bowl",
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
  professional: "Professional",
  male: "Male",
  female: "Female",
  other: "Other",
  submitted: "Submitted",
  under_review: "Under review",
  approved: "Approved",
  rejected: "Payment issue",
  incomplete: "Incomplete",
  queued: "Queued",
  live: "Live",
  sold: "Sold",
  unsold: "Unsold",
  withdrawn: "Withdrawn",
  scheduled: "Scheduled",
  paused: "Paused",
  completed: "Completed",
  abandoned: "Abandoned",
  postponed: "Postponed",
  normal: "Result",
  tie: "Tie",
  no_result: "No result",
  general: "General",
  registration: "Registration",
  auction: "Auction",
  match_day: "Match day",
  notice: "Important notice",
  title: "Title sponsor",
  powered_by: "Powered by",
  associate: "Associate sponsor",
  partner: "Partner",
  certificate: "Certificate",
  identity: "Identity document",
  super_admin: "Super Admin",
  auction_admin: "Auction Admin",
  registration_admin: "Registration Admin",
  content_admin: "Content Admin",
  web: "Online registration",
  admin: "Added by admin",
  import: "Imported",
  direct: "Direct signing",
  retained: "Retained",
  pending: "Payment to check",
  verified: "Payment verified",
  offline: "Paid offline",
};

export const label = (v: string | null | undefined) => (v ? (LABELS[v] ?? v) : "—");

export const ROLE_SHORT: Record<PlayingRole, string> = {
  batsman: "BAT",
  bowler: "BOWL",
  all_rounder: "AR",
  wicketkeeper: "WK",
};
