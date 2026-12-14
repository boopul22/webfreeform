/**
 * Feature limits per plan: the ONE place where plan gates for the parity features live
 * (docs/plan/11-feature-parity.md, owner decision 2026-12-13).
 *
 * Free has every feature, with fair limits (owner decision 2026-12-14: no launch-only phase; Free keeps
 * everything). Pro and Agency raise the limits. Submission quota, recipients per form and retention ceilings come
 * from the D1 `plans` table (src/server/app/plans.ts); this map covers the feature gates.
 *
 * Pure data, no runtime imports: the dashboard imports it too (packages/dashboard/src/lib/api.ts) to show limits.
 */

export type SpamLevel = "basic" | "strict";
export type EmailTemplate = "table" | "plain" | "minimal" | "compact" | "custom";
export type IntegrationType = "webhook" | "slack" | "discord" | "telegram" | "google_sheets";
export type ApiScope = "forms:read" | "forms:write" | "submissions:read" | "submissions:write";
export type TeamRole = "owner" | "admin" | "member";
export type RecipientDelivery = "to" | "cc" | "bcc";

export const SPAM_LEVELS: readonly SpamLevel[] = ["basic", "strict"];
export const EMAIL_TEMPLATES: readonly EmailTemplate[] = ["table", "plain", "minimal", "compact", "custom"];
export const INTEGRATION_TYPES: readonly IntegrationType[] = ["webhook", "slack", "discord", "telegram", "google_sheets"];
/** forms:write (create and set up forms, linked emails, integrations) is used by the MCP server only. */
export const API_SCOPES: readonly ApiScope[] = ["forms:read", "forms:write", "submissions:read", "submissions:write"];
export const TEAM_ROLES: readonly Exclude<TeamRole, "owner">[] = ["admin", "member"];

export interface FeatureLimits {
  notifications: {
    /** Cc/Bcc roles for the form's verified recipients, and the `ccemail` field (verified addresses only). */
    ccBcc: boolean;
    templates: readonly EmailTemplate[];
    introText: boolean;
    emailGrouping: boolean;
    visitorIp: boolean;
    /** W1-D: per-recipient conditions ("only when field X is Y"). */
    routingRules: boolean;
    /** W1-D: per-recipient daily digest instead of one email per submission. */
    dailyDigest: boolean;
    /** W1-D: the owner's own HTML template ("custom" must also be in `templates`). */
    customTemplate: boolean;
  };
  autoresponder: {
    enabled: boolean;
    /** Upper bound and default for forms.autoresponder_daily_cap. */
    dailyCapPerForm: number;
    /** At most this many autoresponses to one address from one form per 24 h. */
    perAddressPerFormPerDay: number;
    /** At most this many autoresponses to one address per 24 h across the whole instance. */
    perAddressPerDay: number;
    /** Enabling needs a captcha on the form (T03). Relax here if the owner decides otherwise. */
    requireCaptcha: boolean;
  };
  uploads: {
    enabled: boolean;
    maxFilesPerSubmission: number;
    /** Total bytes of all files in one submission. */
    maxBytesPerSubmission: number;
    /** Stored bytes per account per calendar month (usage.upload_bytes). */
    monthlyBytes: number;
  };
  integrations: {
    enabled: boolean;
    types: readonly IntegrationType[];
    /** Enabled + disabled integrations per form (R-OUT-4: at most 5 outbound targets per submission). */
    maxPerForm: number;
    /** May the owner switch on the per-submission `webhook` field (must match a registered webhook URL). */
    webhookField: boolean;
  };
  api: {
    enabled: boolean;
    maxKeys: number;
    scopes: readonly ApiScope[];
    requestsPerHour: number;
    /** Short burst window enforced with the RL_API_KEY binding (per 10 s). */
    burstPer10s: number;
  };
  spam: { strict: boolean };
  /** Per-form spam rules (W1-B): block lists, duplicate filter, AI check. */
  spamRules: {
    enabled: boolean;
    /** Most entries in each list (words, emails, domains, countries). */
    maxEntriesPerList: number;
    /** May a form use the AI check (on by default). */
    aiCheck: boolean;
    /** AI checks per account per UTC day; past it, submissions are stored without the check. */
    aiChecksPerDay: number;
  };
  retention: { forever: boolean };
  team: { enabled: boolean; maxMembers: number };
  submissions: { csvExportsPerHour: number };
  /** W1-C inbox upgrade (star, archive and filters are always on). */
  inbox: {
    /** Internal notes on a submission. */
    notes: boolean;
    /** Lead status, assignee and follow-up date. */
    leads: boolean;
    /** Edit a submission's field values in the dashboard. */
    edit: boolean;
    /** The per-form Insights card (submissions per day, countries, sources). */
    insights: boolean;
  };
}

/** Free: every feature on, with fair limits (owner decision 2026-12-14). */
export const FREE_LIMITS: FeatureLimits = {
  notifications: {
    ccBcc: true, templates: EMAIL_TEMPLATES, introText: true, emailGrouping: true, visitorIp: true,
    routingRules: true, dailyDigest: true, customTemplate: true,
  },
  autoresponder: { enabled: true, dailyCapPerForm: 100, perAddressPerFormPerDay: 1, perAddressPerDay: 3, requireCaptcha: true },
  uploads: { enabled: true, maxFilesPerSubmission: 5, maxBytesPerSubmission: 10 * 1024 * 1024, monthlyBytes: 1024 * 1024 * 1024 },
  integrations: { enabled: true, types: INTEGRATION_TYPES, maxPerForm: 5, webhookField: true },
  api: { enabled: true, maxKeys: 3, scopes: API_SCOPES, requestsPerHour: 1000, burstPer10s: 50 },
  spam: { strict: true },
  spamRules: { enabled: true, maxEntriesPerList: 200, aiCheck: true, aiChecksPerDay: 1000 },
  retention: { forever: false },
  team: { enabled: true, maxMembers: 3 },
  submissions: { csvExportsPerHour: 20 },
  inbox: { notes: true, leads: true, edit: true, insights: true },
};

const PRO_LIMITS: FeatureLimits = {
  ...FREE_LIMITS,
  autoresponder: { ...FREE_LIMITS.autoresponder, dailyCapPerForm: 500 },
  // Storage is 2x Web3Forms (their Pro 5 GB, Agency 10 GB; web3forms.com/llms.txt, 14 Dec 2026).
  uploads: { ...FREE_LIMITS.uploads, monthlyBytes: 10 * 1024 * 1024 * 1024 },
  api: { ...FREE_LIMITS.api, maxKeys: 10 },
  spamRules: { ...FREE_LIMITS.spamRules, aiChecksPerDay: 5000 },
  retention: { forever: true },
  team: { enabled: true, maxMembers: 5 },
};

const AGENCY_LIMITS: FeatureLimits = {
  ...PRO_LIMITS,
  autoresponder: { ...PRO_LIMITS.autoresponder, dailyCapPerForm: 1000 },
  uploads: { ...PRO_LIMITS.uploads, monthlyBytes: 20 * 1024 * 1024 * 1024 },
  spamRules: { ...PRO_LIMITS.spamRules, aiChecksPerDay: 20000 },
  team: { enabled: true, maxMembers: 20 },
};

export const PLAN_FEATURE_LIMITS: Record<string, FeatureLimits> = {
  free: FREE_LIMITS,
  pro: PRO_LIMITS,
  agency: AGENCY_LIMITS,
};

/** The limits that apply to an account on `planId`. Unknown plans (self-host custom rows) get Free. */
export function featureLimits(planId: string | null | undefined): FeatureLimits {
  return PLAN_FEATURE_LIMITS[planId ?? "free"] ?? FREE_LIMITS;
}
