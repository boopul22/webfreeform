import { createAuthClient } from "better-auth/react";
import { magicLinkClient } from "better-auth/client/plugins";

/**
 * Better Auth client. Same origin as the API: in dev Vite proxies /api to the Worker, in production the
 * Worker serves both. X-Requested-With marks calls as coming from this SPA (the server refuses magic-link
 * verification without it, so a mail scanner opening a URL directly can't use a link up).
 */
export const authClient = createAuthClient({
  baseURL: window.location.origin,
  basePath: "/api/auth",
  fetchOptions: { headers: { "X-Requested-With": "fetch" } },
  plugins: [magicLinkClient()],
});

export const { useSession } = authClient;
