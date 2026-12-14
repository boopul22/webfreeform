import { describe, expect, it } from "vitest";
import { discordPayload, sendDiscord } from "../../src/server/integrations/discord";
import { rowFor, sheetCell } from "../../src/server/integrations/sheets";
import { sendSlack, slackPayload } from "../../src/server/integrations/slack";
import type { DeliveryPayload } from "../../src/server/integrations/store";
import { telegramMessageBody, telegramText } from "../../src/server/integrations/telegram";
import { GOLDEN, json, mockFetch } from "./integrations-helpers";

/** R-OUT-6 golden payload: `@everyone <!channel> <@U1> [x](https://e) =1+1 <b>` in a name, a value and the form name. */
const p: DeliveryPayload = {
  formId: "frm_1",
  formName: GOLDEN,
  submissionId: "sub_1",
  submittedAt: Date.UTC(2026, 11, 13, 10, 0, 0),
  fields: { [GOLDEN]: GOLDEN, email: "ada@example.com" },
  attachments: [],
};

describe("Slack encoder", () => {
  it("puts every tenant value in plain_text and escapes the notification text", () => {
    const body = slackPayload(p) as { text: string; blocks: { type: string; text?: { type: string; text: string }; elements?: { type: string }[] }[] };
    expect(body.text).toBe("New submission: @everyone &lt;!channel&gt; &lt;@U1&gt; [x](https://e) =1+1 &lt;b&gt;");
    for (const b of body.blocks) {
      if (b.text) expect(b.text.type).toBe("plain_text");
      for (const e of b.elements ?? []) expect(e.type).toBe("plain_text");
    }
    expect(body.blocks[1]!.text!.text).toBe(`${GOLDEN}: ${GOLDEN}`);
    expect(JSON.stringify(body)).not.toContain("mrkdwn");
    expect(body).toMatchObject({ unfurl_links: false, unfurl_media: false });
  });
  it("refuses a URL that is not a Slack webhook without calling it", async () => {
    const { calls } = mockFetch(() => new Response("ok"));
    const r = await sendSlack({ url: "https://evil.example.com/services/T000/B000/xxx" }, p);
    expect(r).toMatchObject({ ok: false, permanent: true });
    expect(calls).toHaveLength(0);
  });
  it("posts to Slack and marks a removed webhook as permanent", async () => {
    const url = "https://hooks.slack.com/services/T0001ABCD/B0001ABCD/abcdefghijklmnopqrstuvwx";
    mockFetch(() => new Response("ok"));
    expect((await sendSlack({ url }, p)).ok).toBe(true);
    mockFetch(() => new Response("no_service", { status: 404 }));
    expect(await sendSlack({ url }, p)).toMatchObject({ ok: false, permanent: true, error: "HTTP 404: no_service" });
  });
});

describe("Discord encoder", () => {
  it("never pings and escapes Markdown", () => {
    const body = discordPayload(p) as { allowed_mentions: unknown; embeds: { title: string; fields: { name: string; value: string }[] }[] };
    expect(body.allowed_mentions).toEqual({ parse: [] });
    const escaped = "\\@everyone \\<!channel\\> \\<\\@U1\\> \\[x\\]\\(https\\://e\\) =1+1 \\<b\\>";
    expect(body.embeds[0]!.title).toBe(`New submission: ${escaped}`);
    expect(body.embeds[0]!.fields[0]).toEqual({ name: escaped, value: escaped, inline: false });
  });
  it("normalises discordapp.com and honours retry_after", async () => {
    const { calls } = mockFetch(() => json({ retry_after: 7.2 }, 429));
    const r = await sendDiscord({ url: `https://discordapp.com/api/webhooks/123456789012345678/${"a".repeat(68)}` }, p);
    expect(calls[0]!.url.startsWith("https://discord.com/api/webhooks/")).toBe(true);
    expect(r).toMatchObject({ ok: false, retryAfter: 8 });
  });
});

describe("Telegram encoder", () => {
  it("escapes HTML, wraps values in <code> and turns previews off", () => {
    const text = telegramText(p);
    const esc = "@everyone &lt;!channel&gt; &lt;@U1&gt; [x](https://e) =1+1 &lt;b&gt;";
    expect(text).toContain(`Form: <code>${esc}</code>`);
    expect(text).toContain(`<code>${esc}</code>\n<code>${esc}</code>`);
    // The only tags are ours.
    expect(text.replace(/<\/?(b|code)>/g, "")).not.toMatch(/[<>]/);
    expect(telegramMessageBody("42", p)).toMatchObject({ chat_id: "42", parse_mode: "HTML", link_preview_options: { is_disabled: true } });
  });
  it("stays under 4,096 characters", () => {
    const many: DeliveryPayload = { ...p, fields: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`f${i}`, "<".repeat(900)])) };
    const text = telegramText(many);
    expect(text.length).toBeLessThanOrEqual(4096);
    expect(text).toMatch(/more fields in the dashboard/);
  });
});

describe("Sheets encoder", () => {
  it("prefixes formula characters and leaves other text alone", () => {
    expect(sheetCell("=1+1")).toBe("'=1+1");
    expect(sheetCell("+44 20")).toBe("'+44 20");
    expect(sheetCell("-5")).toBe("'-5");
    expect(sheetCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(sheetCell("hello =1")).toBe("hello =1");
    // The golden value starts with "@": both the header cell and the value become text.
    const row = rowFor(["Timestamp", `'${GOLDEN}`, "email"], p);
    expect(row).toEqual(["2026-12-13 10:00:00 UTC", `'${GOLDEN}`, "ada@example.com"]);
    const evil = rowFor(["Timestamp", "x"], { ...p, fields: { x: "=HYPERLINK(\"https://e\")" } });
    expect(evil[1]).toBe("'=HYPERLINK(\"https://e\")");
  });
});
