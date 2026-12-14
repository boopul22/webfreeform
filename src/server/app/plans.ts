import type { Env } from "../env";

export interface PlanLimits {
  id: string;
  name: string;
  monthlySubmissions: number | null; // null = unlimited
  recipientsPerForm: number;
  maxForms: number | null;
  defaultRetentionDays: number | null;
  features: Record<string, boolean>;
}

const FALLBACK: PlanLimits = {
  id: "free",
  name: "Free",
  monthlySubmissions: 500,
  recipientsPerForm: 2,
  maxForms: null,
  defaultRetentionDays: 30,
  features: {},
};

/** Plan limits come from the D1 `plans` table (self-hosters edit rows, not code). */
export async function getPlan(env: Env, planId: string, override: number | null = null): Promise<PlanLimits> {
  const row = await env.DB.prepare(
    `SELECT id, name, monthly_submissions, recipients_per_form, max_forms, default_retention_days, features
       FROM plans WHERE id = ?1`,
  )
    .bind(planId)
    .first<{ id: string; name: string; monthly_submissions: number | null; recipients_per_form: number; max_forms: number | null; default_retention_days: number | null; features: string }>();
  if (!row) return { ...FALLBACK, monthlySubmissions: override ?? FALLBACK.monthlySubmissions };
  let features: Record<string, boolean> = {};
  try {
    features = JSON.parse(row.features);
  } catch {
    /* keep empty */
  }
  return {
    id: row.id,
    name: row.name,
    monthlySubmissions: override ?? row.monthly_submissions,
    recipientsPerForm: row.recipients_per_form,
    maxForms: row.max_forms,
    defaultRetentionDays: row.default_retention_days,
    features,
  };
}

export const currentMonth = (now = Date.now()) => new Date(now).toISOString().slice(0, 7);

export async function getUsage(env: Env, ownerId: string, month = currentMonth()) {
  const row = await env.DB.prepare(
    `SELECT submissions, spam_submissions, emails_sent, upload_bytes FROM usage WHERE owner_id = ?1 AND month = ?2`,
  )
    .bind(ownerId, month)
    .first<{ submissions: number; spam_submissions: number; emails_sent: number; upload_bytes: number }>();
  return {
    month,
    submissions: row?.submissions ?? 0,
    spam: row?.spam_submissions ?? 0,
    emailsSent: row?.emails_sent ?? 0,
    uploadBytes: row?.upload_bytes ?? 0,
  };
}
