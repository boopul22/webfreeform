import type { Env } from "../env";
import type { Availability } from "../app/types";
import type { IntegrationType } from "../app/features";

/**
 * Instance-level availability, computed from config only (no I/O). One source for the dashboard (MeData,
 * IntegrationsData), the settings API (refuse to enable) and the delivery path (skip when unavailable).
 *
 * Telegram and Google Sheets are fully built but stay "Coming soon" until the owner sets their secrets
 * (docs/plan/11-feature-parity.md, "Switching on Telegram and Google Sheets"). Setting them needs no code change.
 */
const set = (v: string | undefined) => typeof v === "string" && v.trim().length > 0;

export function telegramAvailable(env: Env): boolean {
  return set(env.TELEGRAM_BOT_TOKEN) && set(env.TELEGRAM_BOT_USERNAME) && set(env.TELEGRAM_WEBHOOK_SECRET);
}

export function googleSheetsAvailable(env: Env): boolean {
  return (
    (env.GOOGLE_SHEETS_ENABLED ?? "").trim().toLowerCase() === "true" &&
    set(env.GOOGLE_CLIENT_ID) &&
    set(env.GOOGLE_CLIENT_SECRET) &&
    set(env.GOOGLE_PICKER_API_KEY) &&
    set(env.GOOGLE_PROJECT_NUMBER)
  );
}

export function uploadsAvailable(env: Env): boolean {
  return !!env.UPLOADS;
}

export function integrationAvailability(env: Env): Record<IntegrationType, boolean> {
  return {
    webhook: true,
    slack: true,
    discord: true,
    telegram: telegramAvailable(env),
    google_sheets: googleSheetsAvailable(env),
  };
}

export function availability(env: Env): Availability {
  return { uploads: uploadsAvailable(env), integrations: integrationAvailability(env) };
}

export function isIntegrationAvailable(env: Env, type: IntegrationType): boolean {
  return integrationAvailability(env)[type] === true;
}
