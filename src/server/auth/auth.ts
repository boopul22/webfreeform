import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { magicLink } from "better-auth/plugins";
import { loginEmail } from "../email/templates/login";
import type { Env } from "../env";
import { isDev } from "../env";
import { newId, sha256Hex } from "../ids";
import { sendEmail } from "../mailer";
import { ipSubject } from "../ratelimit";
import { provisionVerifiedOwner, sendWelcome } from "./provision";
import { inDeletionGrace } from "./session";
import { appOrigin, safeNext, siteOrigin } from "./urls";

export const SESSION_COOKIE = "wff_session";
const MAGIC_LINK_TTL_S = 15 * 60;
// Sign-in link limits. A per-email cap alone lets anyone lock a victim out of email sign-in by asking for
// links to their address, so the tight cap is per email *and* IP; the per-email cap is only a looser
// anti-bombing ceiling that one IP (10 links/h, Better Auth's limiter below) cannot reach on its own.
const LINKS_PER_EMAIL_IP_PER_HOUR = 3;
const LINKS_PER_EMAIL_PER_HOUR = 10;
const HOUR = 3_600_000;

export const googleEnabled = (env: Env) => !!(env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim());

/** Count one sign-in link against a fixed one-hour window. Stored in Better Auth's rate_limits table. */
async function bumpHourlyCounter(env: Env, key: string): Promise<number> {
  const now = Date.now();
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits (id, key, count, last_request) VALUES (?1, ?2, 1, ?3)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN last_request < ?4 THEN 1 ELSE count + 1 END,
       last_request = CASE WHEN last_request < ?4 THEN ?3 ELSE last_request END
     RETURNING count`,
  )
    .bind(newId("rl"), key, now, now - HOUR)
    .first<{ count: number }>();
  return row?.count ?? 0;
}

/** The client network a magic-link limit applies to: IPv4 address or IPv6 /64 (same unit as /submit). */
export const ipBucket = ipSubject;

/** Per-email limits on sign-in links (Better Auth's own limiter is per IP). */
export async function checkEmailRateLimit(env: Env, email: string, ip: string | null) {
  const emailHash = await sha256Hex(email.toLowerCase());
  const tooMany = () =>
    new APIError("TOO_MANY_REQUESTS", { message: "Too many sign-in links were requested for this email. Wait an hour and try again." });
  if (ip && (await bumpHourlyCounter(env, `wff:magic-link:${emailHash}:${await sha256Hex(ipBucket(ip))}`)) > LINKS_PER_EMAIL_IP_PER_HOUR) {
    throw tooMany();
  }
  if ((await bumpHourlyCounter(env, `wff:magic-link:${emailHash}`)) > LINKS_PER_EMAIL_PER_HOUR) throw tooMany();
}

/**
 * Better Auth for one request. The Worker's env (D1 binding, secrets) only exists per request, and
 * baseURL follows the request origin in dev (LAN IP over plain http, so cookies are not Secure there).
 */
/**
 * No trusted providers: Better Auth then links a Google login to an existing account only when Google says
 * email_verified. Trusting "google" skipped that check, so a Google identity carrying someone's address without
 * proving it could sign in as them (account takeover, security review 2026-12-13).
 */
export const ACCOUNT_LINKING = { enabled: true, trustedProviders: [] as string[] };

/**
 * user.create.before: every account starts with a proven address. Magic link creates users already verified;
 * a Google sign-up whose email Google has not verified is refused instead of squatting the address.
 */
export const refuseUnverifiedUser = async <U extends { emailVerified: boolean }>(user: U) => (user.emailVerified ? { data: user } : false);

export function createAuth(env: Env, req: Request) {
  const origin = appOrigin(env, req);
  const trusted = [origin, siteOrigin(env)].filter((o): o is string => !!o);

  return betterAuth({
    appName: env.APP_NAME,
    baseURL: origin,
    basePath: "/api/auth",
    secret: env.SECRET_KEY,
    database: env.DB,
    telemetry: { enabled: false },
    trustedOrigins: trusted,
    emailAndPassword: { enabled: false },
    rateLimit: {
      enabled: true,
      storage: "database",
      modelName: "rate_limits",
      fields: { lastRequest: "last_request" },
      customRules: { "/sign-in/magic-link": { window: 3600, max: 10 } }, // per IP
    },
    advanced: {
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      useSecureCookies: origin.startsWith("https://"),
      cookies: { session_token: { name: SESSION_COOKIE } },
      database: {
        // No runtime schema check. Better Auth caches it per instance, but createAuth builds a new instance on
        // every request, so each request paid about 11 extra D1 round trips (pragma_table_info and sqlite_master
        // lookups). Our own migrations/ folder manages the schema.
        validateSchema: false,
        generateId: ({ model }) =>
          newId(model === "user" ? "usr" : model === "session" ? "ses" : model === "account" ? "acc" : model === "verification" ? "ver" : "rl"),
      },
    },
    session: {
      modelName: "sessions",
      expiresIn: 30 * 24 * 3600,
      updateAge: 24 * 3600,
      fields: { expiresAt: "expires_at", createdAt: "created_at", updatedAt: "updated_at", ipAddress: "ip_address", userAgent: "user_agent", userId: "user_id" },
    },
    user: {
      modelName: "users",
      fields: { emailVerified: "email_verified", createdAt: "created_at", updatedAt: "updated_at" },
      additionalFields: {
        plan: { type: "string", required: false, defaultValue: "free", input: false },
        role: { type: "string", required: false, defaultValue: "user", input: false },
        status: { type: "string", required: false, defaultValue: "active", input: false },
        // Returned so getSessionState reads it from the user row Better Auth already loads, instead of a third
        // sequential D1 query. It only ever goes to the account's own owner.
        deletedAt: { type: "number", required: false, input: false, returned: true, fieldName: "deleted_at" },
        submissionLimitOverride: { type: "number", required: false, input: false, returned: false, fieldName: "submission_limit_override" },
      },
    },
    account: {
      modelName: "accounts",
      fields: {
        accountId: "account_id", providerId: "provider_id", userId: "user_id", accessToken: "access_token", refreshToken: "refresh_token",
        idToken: "id_token", accessTokenExpiresAt: "access_token_expires_at", refreshTokenExpiresAt: "refresh_token_expires_at",
        createdAt: "created_at", updatedAt: "updated_at",
      },
      accountLinking: ACCOUNT_LINKING,
      // We never call Google APIs, but Better Auth stores the OAuth tokens; keep them encrypted at rest.
      encryptOAuthTokens: true,
    },
    verification: {
      modelName: "verifications",
      fields: { expiresAt: "expires_at", createdAt: "created_at", updatedAt: "updated_at" },
    },
    socialProviders: googleEnabled(env)
      ? { google: { clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET!, prompt: "select_account" } }
      : {},
    plugins: [
      magicLink({
        expiresIn: MAGIC_LINK_TTL_S,
        storeToken: "hashed",
        sendMagicLink: async ({ email: rawEmail, url, token }) => {
          const email = rawEmail.trim().toLowerCase();
          await checkEmailRateLimit(env, email, req.headers.get("cf-connecting-ip"));
          const existing = await env.DB.prepare(`SELECT status, deleted_at FROM users WHERE email = ?1`)
            .bind(email)
            .first<{ status: string | null; deleted_at: number | null }>();
          // Blocked accounts, and deleted accounts past the 30-day grace period, get no email; the response stays
          // identical (no account enumeration). Inside the grace period the link signs in to the restore screen.
          if (existing && ((existing.status ?? "active") !== "active" || (existing.deleted_at && !inDeletionGrace(existing.deleted_at)))) return;

          // Our link opens the SPA confirm page, which POSTs nothing on load: mail scanners that prefetch
          // links can't use the token up. The page calls /magic-link/verify only after a click.
          const next = safeNext(new URL(url).searchParams.get("callbackURL") ?? "/");
          const link = new URL("/auth/callback", origin);
          link.searchParams.set("token", token);
          if (next !== "/") link.searchParams.set("next", next);
          const mail = loginEmail({ appName: env.APP_NAME, url: link.toString(), isSignup: !existing, minutes: MAGIC_LINK_TTL_S / 60 });
          const res = await sendEmail(env, { from: { email: env.MAIL_FROM, name: env.APP_NAME }, to: email, ...mail });
          if (!res.ok) throw new APIError("BAD_REQUEST", { message: "We could not send the email. Check the address and try again." });
        },
      }),
    ],
    databaseHooks: {
      user: {
        create: {
          before: refuseUnverifiedUser,
          after: async (user) => {
            if (!user.emailVerified) return;
            const first = await provisionVerifiedOwner(env, user.id, user.email);
            if (first) await sendWelcome(env, user.email, first, { app: origin, site: siteOrigin(env) });
          },
        },
        update: {
          after: async (user) => {
            if (!user.emailVerified) return;
            const first = await provisionVerifiedOwner(env, user.id, user.email);
            if (first) await sendWelcome(env, user.email, first, { app: origin, site: siteOrigin(env) });
          },
        },
      },
      session: {
        create: {
          // Blocked accounts, and deleted accounts past the grace period, can't get a session by any method. A
          // deleted account inside the grace period can: that session only reaches the restore route (app/router.ts).
          before: async (session) => {
            const u = await env.DB.prepare(`SELECT status, deleted_at FROM users WHERE id = ?1`)
              .bind(session.userId)
              .first<{ status: string | null; deleted_at: number | null }>();
            if (!u || (u.status ?? "active") !== "active" || (u.deleted_at && !inDeletionGrace(u.deleted_at))) return false;
            return { data: session };
          },
        },
      },
    },
    logger: { level: isDev(env) ? "warn" : "error" },
  });
}

export type Auth = ReturnType<typeof createAuth>;
