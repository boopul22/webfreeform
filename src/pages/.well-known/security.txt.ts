/**
 * RFC 9116 security.txt at /.well-known/security.txt. Prerendered: Expires is one year after the build,
 * so any deploy within the year keeps it valid.
 * TODO(owner): make sure the security@ mailbox exists and is read, or change Contact to a real address.
 */
import type { APIRoute } from "astro";
import { SITE } from "../../data/site";

export const prerender = true;

export const GET: APIRoute = () => {
  const expires = new Date(Date.now() + 365 * 86_400_000);
  expires.setUTCHours(0, 0, 0, 0);
  const body = [
    "Contact: mailto:security@webfreeform.com",
    `Contact: ${SITE.url}/contact?topic=security`,
    `Expires: ${expires.toISOString()}`,
    "Preferred-Languages: en",
    `Canonical: ${SITE.url}/.well-known/security.txt`,
    "",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};
