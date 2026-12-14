import type { Env } from "../env";
import { newId } from "../ids";
import { AppError, bad } from "../app/errors";
import { featureLimits, type IntegrationType } from "../app/features";
import { normaliseDiscordUrl } from "../app/validation";
import { isIntegrationAvailable } from "./availability";
import { discordDisplay } from "./discord";
import { checkOutboundUrl } from "./outbound";
import { slackDisplay } from "./slack";
import { getIntegration, sealConfig, type IntegrationConfig, type IntegrationRow } from "./store";
import { newSigningSecret } from "./webhook";

export const NOT_AVAILABLE = "Not available on this server yet.";

/** Plan gate + instance availability for one type. */
export function gateIntegration(env: Env, plan: string, type: IntegrationType) {
  const limits = featureLimits(plan).integrations;
  if (!limits.enabled || !limits.types.includes(type)) throw new AppError(403, "Integrations are not part of your plan.");
  if (!isIntegrationAvailable(env, type)) throw new AppError(409, NOT_AVAILABLE);
  return limits;
}

export async function assertIntegrationRoom(env: Env, plan: string, formId: string) {
  const max = featureLimits(plan).integrations.maxPerForm;
  const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM integrations WHERE form_id = ?1`).bind(formId).first<{ n: number }>();
  if ((n?.n ?? 0) >= max) throw new AppError(409, `A form can have up to ${max} integrations. Remove one to add another.`);
}

export async function insertIntegration(
  env: Env,
  o: { formId: string; type: IntegrationType; name: string | null; enabled: boolean; config: IntegrationConfig; display: Record<string, string> },
): Promise<IntegrationRow> {
  const now = Date.now();
  const id = newId("int", now);
  await env.DB.prepare(
    `INSERT INTO integrations (id, form_id, type, name, enabled, config_enc, config_public, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)`,
  )
    .bind(id, o.formId, o.type, o.name, o.enabled ? 1 : 0, await sealConfig(env, o.config), JSON.stringify(o.display), now)
    .run();
  return (await getIntegration(env, id))!;
}

export const cleanIntegrationName = (n: string | null | undefined) => {
  const s = (n ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  return s ? s.slice(0, 80) : null;
};

export async function webhookUrlOrThrow(env: Env, raw: string): Promise<string> {
  const url = raw.trim();
  const problem = await checkOutboundUrl(env, url);
  if (problem) throw bad(problem, "url");
  return url;
}

/**
 * Webhook, Slack or Discord: the URL-only integrations, created the same way from the dashboard and the MCP
 * server. The caller has checked form ownership and validated the URL's shape (integrationCreateSchema).
 * A webhook's signing secret is returned once, here.
 */
export async function createUrlIntegration(
  env: Env,
  plan: string,
  formId: string,
  input: { type: "webhook" | "slack" | "discord"; url: string; name?: string | null },
): Promise<{ row: IntegrationRow; signingSecret?: string }> {
  gateIntegration(env, plan, input.type);
  await assertIntegrationRoom(env, plan, formId);
  const name = cleanIntegrationName(input.name);
  if (input.type === "webhook") {
    const url = await webhookUrlOrThrow(env, input.url);
    const secret = newSigningSecret();
    const row = await insertIntegration(env, { formId, type: "webhook", name, enabled: true, config: { url, secret }, display: { host: new URL(url).hostname } });
    return { row, signingSecret: secret };
  }
  if (input.type === "slack") {
    return { row: await insertIntegration(env, { formId, type: "slack", name, enabled: true, config: { url: input.url }, display: slackDisplay(input.url) }) };
  }
  const url = normaliseDiscordUrl(input.url);
  return { row: await insertIntegration(env, { formId, type: "discord", name, enabled: true, config: { url }, display: discordDisplay(url) }) };
}
