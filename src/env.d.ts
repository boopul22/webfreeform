import type { Env as AppEnv } from "./server/env";

// Types `import { env } from "cloudflare:workers"` with our bindings from cloudflare.config.ts.
declare global {
  namespace Cloudflare {
    interface Env extends AppEnv {}
  }
}

interface ImportMetaEnv {
  /** Google Analytics 4 measurement ID (G-...). Empty or missing = no analytics and no consent banner. */
  readonly PUBLIC_GA_ID?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
