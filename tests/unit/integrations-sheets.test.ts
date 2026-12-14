import { describe, expect, it } from "vitest";
import { encryptSecret } from "../../src/server/crypto";
import type { Env } from "../../src/server/env";
import { completeGoogleConnect, getAccessToken, GoogleAuthRevoked, pkceChallenge, startGoogleConnect } from "../../src/server/integrations/google-oauth";
import { columnLetter, planHeader, rowFor, sendSheets, sheetsFormat, wantedColumns } from "../../src/server/integrations/sheets";
import { sealConfig, type DeliveryPayload } from "../../src/server/integrations/store";
import { appFor, json, mockFetch, setup, SHEETS_ENV } from "./integrations-helpers";

const SPREADSHEET = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789";

async function startFlow(env: Env, form: string, userId = "usr_1") {
  const { authUrl } = await startGoogleConnect(env, { ownerId: "usr_1", userId, formId: form, redirectUri: "https://app.example.test/oauth/google/callback" });
  return new URL(authUrl);
}

const tokenOk = (extra: Record<string, unknown> = {}) =>
  json({ access_token: "ya29.access", expires_in: 3599, refresh_token: "1//refresh", scope: "https://www.googleapis.com/auth/drive.file", token_type: "Bearer", ...extra });

describe("Google OAuth (T58)", () => {
  it("builds an auth URL with the drive.file scope, PKCE S256 and a stored state", async () => {
    const { env, db, form } = setup(SHEETS_ENV);
    const url = await startFlow(env, form);
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/drive.file");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("state")!.length).toBeGreaterThanOrEqual(43);
    const row = db.prepare(`SELECT purpose, data, expires_at - created_at AS ttl FROM link_codes`).get() as { purpose: string; data: string; ttl: number };
    expect(row.purpose).toBe("google_oauth");
    expect(row.ttl).toBe(10 * 60_000);
    expect(row.data).not.toContain(url.searchParams.get("state")!); // state stored hashed, verifier encrypted
  });

  it("exchanges the code with the PKCE verifier and creates a pending integration", async () => {
    const { env, db, form } = setup(SHEETS_ENV);
    const url = await startFlow(env, form);
    const { calls } = mockFetch(() => tokenOk());
    const r = await completeGoogleConnect(env, { state: url.searchParams.get("state"), code: "auth-code", error: null, sessionUserId: "usr_1" });
    expect(r).toMatchObject({ ok: true, formId: form });
    const body = new URLSearchParams(calls[0]!.body);
    expect(calls[0]!.url).toBe("https://oauth2.googleapis.com/token");
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(await pkceChallenge(body.get("code_verifier")!)).toBe(url.searchParams.get("code_challenge"));
    expect(body.get("redirect_uri")).toBe("https://app.example.test/oauth/google/callback");
    const row = db.prepare(`SELECT type, enabled, config_public, config_enc FROM integrations`).get() as Record<string, string | number>;
    expect(row).toMatchObject({ type: "google_sheets", enabled: 0, config_public: '{"pending":"true"}' });
    expect(String(row.config_enc)).not.toContain("1//refresh");
    // State is single use.
    const again = await completeGoogleConnect(env, { state: url.searchParams.get("state"), code: "auth-code", error: null, sessionUserId: "usr_1" });
    expect(again).toMatchObject({ ok: false, reason: "invalid_state" });
  });

  it("refuses a callback from another signed-in user, a missing session and an unknown state", async () => {
    const { env, db, form } = setup(SHEETS_ENV);
    const url = await startFlow(env, form);
    const { calls } = mockFetch(() => tokenOk());
    expect(await completeGoogleConnect(env, { state: url.searchParams.get("state"), code: "c", error: null, sessionUserId: "usr_attacker" })).toMatchObject({ ok: false, reason: "wrong_user" });
    expect(await completeGoogleConnect(env, { state: url.searchParams.get("state"), code: "c", error: null, sessionUserId: null })).toMatchObject({ ok: false, reason: "wrong_user" });
    expect(await completeGoogleConnect(env, { state: "x".repeat(43), code: "c", error: null, sessionUserId: "usr_1" })).toMatchObject({ ok: false, reason: "invalid_state" });
    expect(calls).toHaveLength(0);
    expect(db.prepare(`SELECT COUNT(*) AS n FROM integrations`).get()).toEqual({ n: 0 });
  });

  it("refuses a grant without the drive.file scope and revokes it", async () => {
    const { env, form } = setup(SHEETS_ENV);
    const url = await startFlow(env, form);
    const { calls } = mockFetch((u) => (u.pathname === "/token" ? tokenOk({ scope: "openid" }) : new Response("")));
    expect(await completeGoogleConnect(env, { state: url.searchParams.get("state"), code: "c", error: null, sessionUserId: "usr_1" })).toMatchObject({ ok: false, reason: "scope" });
    expect(calls.at(-1)!.url).toBe("https://oauth2.googleapis.com/revoke");
  });

  it("refreshes the access token, caches it encrypted, and reports invalid_grant", async () => {
    const { env, kv } = setup(SHEETS_ENV);
    mockFetch(() => json({ access_token: "ya29.new", expires_in: 3599 }));
    expect(await getAccessToken(env, "int_1", "1//refresh")).toBe("ya29.new");
    expect(kv.get("gtok:int_1")).toBeTruthy();
    expect(kv.get("gtok:int_1")).not.toContain("ya29");
    const { calls } = mockFetch(() => json({ access_token: "ya29.other", expires_in: 3599 }));
    expect(await getAccessToken(env, "int_1", "1//refresh")).toBe("ya29.new"); // from cache
    expect(calls).toHaveLength(0);
    mockFetch(() => json({ error: "invalid_grant", error_description: "Token has been expired or revoked." }, 400));
    await expect(getAccessToken(env, "int_2", "1//revoked")).rejects.toBeInstanceOf(GoogleAuthRevoked);
  });
});

describe("Sheets writer", () => {
  const p: DeliveryPayload = {
    formId: "frm_1",
    formName: "Contact",
    submissionId: "sub_1",
    submittedAt: Date.UTC(2026, 11, 13, 10, 0, 0),
    fields: { name: "Ada", message: "=IMPORTXML(\"https://e\")" },
    attachments: [],
  };
  const cfg = { refreshToken: "1//r", spreadsheetId: SPREADSHEET, sheetName: "Leads 'A'" };

  it("plans header rows and column letters", () => {
    expect(planHeader([], wantedColumns(["a", "b"]))).toEqual({ header: ["Timestamp", "a", "b"], add: ["Timestamp", "a", "b"], startColumn: 1 });
    expect(planHeader(["Timestamp", "a"], wantedColumns(["a", "c"]))).toEqual({ header: ["Timestamp", "a", "c"], add: ["c"], startColumn: 3 });
    expect(planHeader(["Timestamp", "a"], wantedColumns(["a"])).add).toEqual([]);
    expect([1, 26, 27, 52, 703].map(columnLetter)).toEqual(["A", "Z", "AA", "AZ", "AAA"]);
  });

  it("builds the chosen extra columns and the summary layout", () => {
    const all = sheetsFormat({ timestamp: true, submissionId: true, formName: true });
    expect(wantedColumns(["name", "email"], all, true)).toEqual(["Timestamp", "Submission ID", "Form", "name", "email", "Files"]);
    const summary = sheetsFormat({ layout: "summary", timestamp: false });
    expect(wantedColumns(["name", "email"], summary)).toEqual(["Submission"]);
    const payload = { ...p, fields: { name: "Ada", note: "=1+1" } };
    expect(rowFor(["Submission"], payload, summary)).toEqual(["name: Ada\nnote: =1+1"]);
    expect(rowFor(["Timestamp", "Submission ID", "Form", "name"], payload, all)).toEqual(["2026-12-13 10:00:00 UTC", p.submissionId, p.formName, "Ada"]);
    // Old connections have no format saved: one column per field with a timestamp.
    expect(sheetsFormat(undefined)).toEqual({ layout: "columns", timestamp: true, submissionId: false, formName: false });
  });

  async function primeToken(env: Env, iid: string) {
    await env.CACHE.put(`gtok:${iid}`, await encryptSecret(env, "ya29.cached"));
  }

  it("writes the header row on first use, then appends RAW rows with formula escaping", async () => {
    const { env } = setup(SHEETS_ENV);
    await primeToken(env, "int_s");
    const { calls } = mockFetch((u, init) => {
      if (init.method === "GET") return json({ range: "x", majorDimension: "ROWS" }); // empty sheet
      return json({ updates: {} });
    });
    const r = await sendSheets(env, "int_s", cfg, p);
    expect(r.ok).toBe(true);
    expect(calls.every((c) => new URL(c.url).hostname === "sheets.googleapis.com")).toBe(true);
    expect(calls.every((c) => c.headers.authorization === "Bearer ya29.cached")).toBe(true);
    const [get] = calls;
    const put = calls.find((c) => c.method === "PUT");
    const append = calls.find((c) => c.method === "POST" && c.url.includes(":append"));
    expect(decodeURIComponent(new URL(get!.url).pathname)).toContain(`/values/'Leads ''A'''!1:1`);
    expect(put!.method).toBe("PUT");
    expect(new URL(put!.url).searchParams.get("valueInputOption")).toBe("RAW");
    expect(JSON.parse(put!.body).values).toEqual([["Timestamp", "name", "message"]]);
    expect(append!.method).toBe("POST");
    expect(new URL(append!.url).searchParams.get("valueInputOption")).toBe("RAW");
    expect(JSON.parse(append!.body).values).toEqual([["2026-12-13 10:00:00 UTC", "Ada", "'=IMPORTXML(\"https://e\")"]]);
  });

  it("appends a column for a new field without touching the others", async () => {
    const { env } = setup(SHEETS_ENV);
    await primeToken(env, "int_s");
    const { calls } = mockFetch((_u, init) => (init.method === "GET" ? json({ values: [["Timestamp", "name", "phone"]] }) : json({})));
    await sendSheets(env, "int_s", cfg, p);
    const put = calls.find((c) => c.method === "PUT")!;
    expect(decodeURIComponent(new URL(put.url).pathname)).toContain(`!D1`);
    expect(JSON.parse(put.body).values).toEqual([["message"]]);
    const append = calls.find((c) => c.method === "POST")!;
    expect(JSON.parse(append.body).values[0]).toEqual(["2026-12-13 10:00:00 UTC", "Ada", "", "'=IMPORTXML(\"https://e\")"]);
  });

  it("widens a tab that is narrower than the new header before writing it", async () => {
    const { env } = setup(SHEETS_ENV);
    await primeToken(env, "int_s");
    const { calls } = mockFetch((u, init) => {
      if (init.method === "GET" && u.href.includes("/values/")) return json({ values: [["a", "b", "c", "d"]] });
      if (init.method === "GET") return json({ properties: { title: "T" }, sheets: [{ properties: { title: "Leads 'A'", sheetId: 7, gridProperties: { columnCount: 4 } } }] });
      return json({});
    });
    const r = await sendSheets(env, "int_s", cfg, p);
    expect(r.ok).toBe(true);
    const widen = calls.find((c) => c.url.includes(":batchUpdate"))!;
    expect(JSON.parse(widen.body).requests[0].appendDimension).toEqual({ sheetId: 7, dimension: "COLUMNS", length: 3 });
    const order = calls.map((c) => (c.url.includes(":batchUpdate") ? "widen" : c.method));
    expect(order.indexOf("widen")).toBeLessThan(order.indexOf("PUT"));
  });

  it("refreshes once on 401, and disables on invalid_grant", async () => {
    const { env } = setup(SHEETS_ENV);
    await primeToken(env, "int_s");
    let first = true;
    const { calls } = mockFetch((u, init) => {
      if (u.hostname === "oauth2.googleapis.com") return json({ access_token: "ya29.fresh", expires_in: 3599 });
      if (init.method === "GET" && first) {
        first = false;
        return json({ error: { message: "expired" } }, 401);
      }
      return init.method === "GET" ? json({ values: [["Timestamp", "name", "message"]] }) : json({});
    });
    expect((await sendSheets(env, "int_s", cfg, p)).ok).toBe(true);
    expect(calls.filter((c) => c.url.startsWith("https://oauth2.googleapis.com/token"))).toHaveLength(1);
    expect(calls.at(-1)!.headers.authorization).toBe("Bearer ya29.fresh");

    const { env: env2 } = setup(SHEETS_ENV);
    mockFetch((u) => (u.hostname === "oauth2.googleapis.com" ? json({ error: "invalid_grant" }, 400) : json({})));
    const r = await sendSheets(env2, "int_x", cfg, p);
    expect(r).toMatchObject({ ok: false, permanent: true, disable: expect.stringMatching(/revoked/) });
  });

  it("treats a deleted spreadsheet as permanent", async () => {
    const { env } = setup(SHEETS_ENV);
    await primeToken(env, "int_s");
    mockFetch(() => json({ error: { code: 404, message: "Requested entity was not found." } }, 404));
    expect(await sendSheets(env, "int_s", cfg, p)).toMatchObject({ ok: false, permanent: true, error: "HTTP 404: Requested entity was not found." });
  });
});

describe("Sheets dashboard flow", () => {
  it("is refused while unavailable, then completes the pending connection with a picked file", async () => {
    const off = setup();
    expect((await appFor(off.env)("POST", `/api/app/forms/${off.form}/integrations/google/start`)).status).toBe(409);

    const { env, db, form } = setup(SHEETS_ENV);
    const call = appFor(env);
    const start = await call("POST", `/api/app/forms/${form}/integrations/google/start`);
    expect(start.status).toBe(200);
    // Simulate a finished OAuth callback: a pending integration with a refresh token.
    db.prepare(`INSERT INTO integrations (id, form_id, type, enabled, config_enc, config_public, created_at, updated_at) VALUES ('int_g', ?, 'google_sheets', 0, ?, '{"pending":"true"}', 0, 0)`).run(
      form,
      await sealConfig(env, { refreshToken: "1//r", spreadsheetId: null, sheetName: null }),
    );
    await env.CACHE.put("gtok:int_g", await encryptSecret(env, "ya29.cached"));
    expect((await call("POST", `/api/app/forms/${form}/integrations/int_g/test`)).status).toBe(409); // not set up yet
    const picker = (await (await call("GET", `/api/app/forms/${form}/integrations/int_g/google/picker`)).json()) as Record<string, string>;
    expect(picker).toMatchObject({ accessToken: "ya29.cached", apiKey: "picker-key", appId: "1234567890" });

    mockFetch(() => json({ properties: { title: "Leads 2026" }, sheets: [{ properties: { title: "Sheet1" } }, { properties: { title: "Web" } }] }));
    const created = await call("POST", `/api/app/forms/${form}/integrations`, { type: "google_sheets", spreadsheetId: SPREADSHEET, sheetName: "Web" });
    expect(created.status).toBe(201);
    expect(((await created.json()) as { integration: unknown }).integration).toMatchObject({ enabled: true, display: { spreadsheet: "Leads 2026", sheet: "Web" } });
  });

  it("creates a new spreadsheet for the user and saves the row format", async () => {
    const { env, db, form } = setup(SHEETS_ENV);
    const call = appFor(env);
    db.prepare(`INSERT INTO integrations (id, form_id, type, enabled, config_enc, config_public, created_at, updated_at) VALUES ('int_n', ?, 'google_sheets', 0, ?, '{"pending":"true"}', 0, 0)`).run(
      form,
      await sealConfig(env, { refreshToken: "1//r", spreadsheetId: null, sheetName: null }),
    );
    await env.CACHE.put("gtok:int_n", await encryptSecret(env, "ya29.cached"));
    const { calls } = mockFetch(() => json({ spreadsheetId: SPREADSHEET, properties: { title: "Contact submissions" } }));
    const r = await call("POST", `/api/app/forms/${form}/integrations/int_n/google/create-sheet`, {
      title: "Contact submissions",
      format: { layout: "summary", submissionId: true },
    });
    expect(r.status).toBe(201);
    const body = JSON.parse(calls[0]!.body);
    expect(calls[0]!.url).toMatch(/^https:\/\/sheets\.googleapis\.com\/v4\/spreadsheets\?/);
    expect(body.properties.title).toBe("Contact submissions");
    expect(body.sheets[0].properties.gridProperties.frozenRowCount).toBe(1);
    const i = ((await r.json()) as { integration: { enabled: boolean; display: Record<string, string> } }).integration;
    expect(i.enabled).toBe(true);
    expect(i.display).toMatchObject({ spreadsheet: "Contact submissions", sheet: "Submissions", layout: "summary", extras: "timestamp,submissionId" });
    expect(i.display.link).toBe(`https://docs.google.com/spreadsheets/d/${SPREADSHEET}/edit`);

    // Change the format later without picking the file again.
    const patched = await call("PATCH", `/api/app/forms/${form}/integrations/int_n`, { format: { layout: "columns", formName: true } });
    expect(patched.status).toBe(200);
    expect(((await patched.json()) as { integration: { display: Record<string, string> } }).integration.display).toMatchObject({
      layout: "columns",
      extras: "timestamp,submissionId,formName",
      sheet: "Submissions",
    });
    expect((await call("PATCH", `/api/app/forms/${form}/integrations/int_n`, { format: { layout: "wide" } })).status).toBe(400);
  });

  it("a picked spreadsheet gets its own Submissions tab, for a new connection and when changing one", async () => {
    const { env, db, form } = setup(SHEETS_ENV);
    const call = appFor(env);
    db.prepare(`INSERT INTO integrations (id, form_id, type, enabled, config_enc, config_public, created_at, updated_at) VALUES ('int_p', ?, 'google_sheets', 0, ?, '{"pending":"true"}', 0, 0)`).run(
      form,
      await sealConfig(env, { refreshToken: "1//r", spreadsheetId: null, sheetName: null }),
    );
    await env.CACHE.put("gtok:int_p", await encryptSecret(env, "ya29.cached"));
    // The user's own spreadsheet: one tab with their data. We add "Submissions" and leave theirs alone.
    const first = mockFetch((u) =>
      u.href.includes(":batchUpdate") ? json({}) : json({ properties: { title: "My leads" }, sheets: [{ properties: { title: "Table data", sheetId: 0 } }] }),
    );
    const r = await call("POST", `/api/app/forms/${form}/integrations/int_p/google/use-sheet`, { spreadsheetId: SPREADSHEET });
    expect(r.status).toBe(200);
    const add = first.calls.find((c) => c.url.includes(":batchUpdate"))!;
    expect(JSON.parse(add.body).requests[0].addSheet.properties.title).toBe("Submissions");
    expect(((await r.json()) as { integration: { enabled: boolean; display: Record<string, string> } }).integration).toMatchObject({
      enabled: true,
      display: { spreadsheet: "My leads", sheet: "Submissions" },
    });

    // Changing to a spreadsheet that already has a Submissions tab (a reconnect) reuses it without adding another.
    const second = mockFetch(() => json({ properties: { title: "Old leads" }, sheets: [{ properties: { title: "Sheet1" } }, { properties: { title: "Submissions" } }] }));
    const again = await call("POST", `/api/app/forms/${form}/integrations/int_p/google/use-sheet`, { spreadsheetId: SPREADSHEET });
    expect(again.status).toBe(200);
    expect(second.calls.some((c) => c.url.includes(":batchUpdate"))).toBe(false);
    expect(((await again.json()) as { integration: { display: Record<string, string> } }).integration.display).toMatchObject({ spreadsheet: "Old leads", sheet: "Submissions" });

    // A file the app cannot open is a clear 400.
    mockFetch(() => new Response("{}", { status: 404 }));
    expect((await call("POST", `/api/app/forms/${form}/integrations/int_p/google/use-sheet`, { spreadsheetId: SPREADSHEET })).status).toBe(400);
  });
});
