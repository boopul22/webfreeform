/**
 * Standard Webhooks signature check (https://www.standardwebhooks.com), which Dodo Payments uses.
 * Signed content: `${webhook-id}.${webhook-timestamp}.${raw body}`, HMAC-SHA256 with the base64 key after "whsec_".
 * The webhook-signature header holds one or more space-separated "v1,<base64>" values (several during key rotation).
 */

const TOLERANCE_S = 5 * 60;

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> | null {
  try {
    const bin = atob(b64);
    const out = new Uint8Array(new ArrayBuffer(bin.length));
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export type SignatureProblem = "missing headers" | "stale timestamp" | "bad secret" | "bad signature";

/** null when the delivery is genuine; otherwise why it was refused. */
export async function verifyWebhookSignature(
  secret: string,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  body: string,
  nowMs = Date.now(),
): Promise<SignatureProblem | null> {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) return "missing headers";
  const ts = Number(timestamp);
  if (!Number.isInteger(ts) || Math.abs(nowMs / 1000 - ts) > TOLERANCE_S) return "stale timestamp";
  const keyBytes = b64ToBytes(secret.startsWith("whsec_") ? secret.slice(6) : secret);
  if (!keyBytes || keyBytes.length === 0) return "bad secret";
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`)));
  for (const part of signature.split(" ")) {
    const [version, value] = part.split(",", 2);
    if (version !== "v1" || !value) continue;
    const given = b64ToBytes(value);
    if (given && timingSafeEqual(given, mac)) return null;
  }
  return "bad signature";
}

/** For tests and the setup script's self-check: sign the way Dodo does. */
export async function signWebhook(secret: string, id: string, timestamp: number, body: string): Promise<string> {
  const keyBytes = b64ToBytes(secret.startsWith("whsec_") ? secret.slice(6) : secret)!;
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`)));
  return `v1,${btoa(String.fromCharCode(...mac))}`;
}
