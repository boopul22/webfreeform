import { describe, expect, it } from "vitest";
import { LIMITS, looksLikeEmail, oneLine, ParseError, parseSubmission } from "../../src/server/parse";

const req = (body: BodyInit, type: string, headers: Record<string, string> = {}) =>
  new Request("https://api.example.test/submit", { method: "POST", body, headers: { "content-type": type, ...headers } });

describe("parseSubmission", () => {
  it("parses JSON and flags wantsJson", async () => {
    const r = await parseSubmission(req(JSON.stringify({ name: "Ada", n: 3, skip: null, tags: ["a", "b"] }), "application/json"));
    expect(r.raw).toEqual({ name: "Ada", n: "3", tags: "a, b" });
    expect(r.wantsJson).toBe(true);
  });

  it("parses urlencoded, joins same-name fields and strips [] suffix", async () => {
    const r = await parseSubmission(req("a=1&opt[]=x&opt[]=y&=dropped", "application/x-www-form-urlencoded"));
    expect(r.raw).toEqual({ a: "1", opt: "x, y" });
    expect(r.wantsJson).toBe(false);
  });

  it("honours Accept: application/json for form posts", async () => {
    const r = await parseSubmission(req("a=1", "application/x-www-form-urlencoded", { accept: "application/json" }));
    expect(r.wantsJson).toBe(true);
  });

  it("parses multipart, keeps file parts apart from fields and skips empty file inputs", async () => {
    const fd = new FormData();
    fd.append("msg", "hi");
    fd.append("docs[]", new Blob(["x"], { type: "text/plain" }), "x.txt");
    fd.append("empty", new Blob([]), "none.txt");
    const r = await parseSubmission(new Request("https://x.test/submit", { method: "POST", body: fd }));
    expect(r.raw).toEqual({ msg: "hi" });
    expect(r.files).toHaveLength(1);
    expect(r.files[0]).toMatchObject({ fieldName: "docs", filename: "x.txt", type: "text/plain" });
    expect(new TextDecoder().decode(r.files[0]!.bytes)).toBe("x");
    expect(r.filesIgnored).toBe(1);
  });

  it("accepts up to 10 MB of files in a multipart body, and refuses too many file parts", async () => {
    const fd = new FormData();
    fd.append("msg", "hi");
    fd.append("f", new Blob([new Uint8Array(10 * 1024 * 1024)]), "big.bin");
    const r = await parseSubmission(new Request("https://x.test/submit", { method: "POST", body: fd }));
    expect(r.files[0]!.bytes.byteLength).toBe(10 * 1024 * 1024);
    const many = new FormData();
    for (let i = 0; i <= LIMITS.maxFileParts; i++) many.append("f", new Blob(["x"]), `${i}.txt`);
    await expect(parseSubmission(new Request("https://x.test/submit", { method: "POST", body: many }))).rejects.toMatchObject({ status: 400 });
  });

  it("returns no files for JSON and urlencoded bodies", async () => {
    expect((await parseSubmission(req("{}", "application/json"))).files).toEqual([]);
  });

  it("truncates long values", async () => {
    const r = await parseSubmission(req(JSON.stringify({ v: "x".repeat(LIMITS.maxValueLength + 50) }), "application/json"));
    expect(r.raw.v.length).toBe(LIMITS.maxValueLength);
  });

  it("rejects too many fields", async () => {
    const body = Object.fromEntries(Array.from({ length: LIMITS.maxFields + 1 }, (_, i) => [`f${i}`, "v"]));
    await expect(parseSubmission(req(JSON.stringify(body), "application/json"))).rejects.toMatchObject({ status: 400 });
  });

  it("rejects bad JSON, arrays, unsupported types and oversized bodies", async () => {
    await expect(parseSubmission(req("{", "application/json"))).rejects.toBeInstanceOf(ParseError);
    await expect(parseSubmission(req("[1]", "application/json"))).rejects.toMatchObject({ status: 400 });
    await expect(parseSubmission(req("hi", "text/plain"))).rejects.toMatchObject({ status: 400 });
    await expect(
      parseSubmission(req("{}", "application/json", { "content-length": String(LIMITS.maxBodyBytes + 1) })),
    ).rejects.toMatchObject({ status: 413 });
  });

  it("caps the bytes actually read when there is no Content-Length (chunked)", async () => {
    const chunk = new TextEncoder().encode(`{"v":"${"x".repeat(300_000)}`);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(ctrl) {
        if (sent++ < 5) ctrl.enqueue(chunk); // ~1.5 MB in total, never announced
        else ctrl.close();
      },
    });
    const r = new Request("https://x.test/submit", { method: "POST", body, headers: { "content-type": "application/json" }, duplex: "half" } as RequestInit);
    expect(r.headers.get("content-length")).toBeNull();
    await expect(parseSubmission(r)).rejects.toMatchObject({ status: 413 });
  });

  it("caps multipart bodies too", async () => {
    const fd = new FormData();
    fd.append("msg", "hi");
    fd.append("file", new Blob([new Uint8Array(LIMITS.maxMultipartBytes + 1)]), "big.bin");
    await expect(parseSubmission(new Request("https://x.test/submit", { method: "POST", body: fd }))).rejects.toMatchObject({
      status: 413,
    });
  });

  it("caps the joined value of a repeated field name", async () => {
    const body = Array.from({ length: 50 }, () => `opt=${"y".repeat(1_000)}`).join("&");
    const r = await parseSubmission(req(body, "application/x-www-form-urlencoded"));
    expect(r.raw.opt.length).toBe(LIMITS.maxValueLength);
  });
});

describe("oneLine / looksLikeEmail", () => {
  it("strips CR/LF and caps length", () => {
    expect(oneLine("a\r\nBcc: x@y\n z")).toBe("a Bcc: x@y  z");
    expect(oneLine("abcdef", 3)).toBe("abc");
  });
  it("accepts plain addresses only", () => {
    expect(looksLikeEmail("a@b.com")).toBe(true);
    for (const bad of ["a@b.com\r\nBcc: x@y", "a@b.com,c@d.com", '"x" <a@b.com>', "no-at", "a@b"]) {
      expect(looksLikeEmail(bad)).toBe(false);
    }
  });
});
