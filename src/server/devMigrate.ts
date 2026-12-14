import type { Env } from "./env";

/**
 * Development only: apply migrations/*.sql to the local D1 simulation on first request.
 * `cf d1 migrations apply --local` needs a real database ID, which a fresh checkout does not have.
 * Uses the same d1_migrations bookkeeping table as cf/wrangler, so the CLIs stay compatible.
 */
const files = import.meta.glob("../../migrations/*.sql", { query: "?raw", import: "default", eager: true }) as Record<
  string,
  string
>;

let ready: Promise<void> | null = null;

export function ensureDevMigrations(env: Env): Promise<void> {
  ready ??= apply(env).catch((err) => {
    ready = null; // allow a retry on the next request
    throw err;
  });
  return ready;
}

async function apply(env: Env) {
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS d1_migrations (
       id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  ).run();
  const { results } = await env.DB.prepare(`SELECT name FROM d1_migrations`).all<{ name: string }>();
  const done = new Set(results.map((r) => r.name));

  const pending = Object.entries(files)
    .map(([path, sql]) => ({ name: path.split("/").pop()!, sql }))
    .filter((m) => !done.has(m.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const m of pending) {
    const statements = splitSql(m.sql).map((s) => env.DB.prepare(s));
    statements.push(env.DB.prepare(`INSERT INTO d1_migrations (name) VALUES (?1)`).bind(m.name));
    await env.DB.batch(statements); // one migration = one atomic batch
    console.log(`[dev] applied migration ${m.name}`);
  }
}

/** Split SQL into statements: drops comments, respects quotes and CREATE TRIGGER ... BEGIN ... END blocks. */
export function splitSql(sql: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (!inQuote && ch === "-" && sql[i + 1] === "-") {
      while (i < sql.length && sql[i] !== "\n") i++;
      cur += "\n";
      continue;
    }
    if (ch === "'") inQuote = !inQuote;
    cur += ch;
    if (!inQuote && ch === ";") {
      const isTrigger = /^\s*CREATE\s+TRIGGER/i.test(cur);
      if (!isTrigger || /\bEND\s*;\s*$/i.test(cur)) {
        if (cur.replace(/;/g, "").trim()) out.push(cur.trim());
        cur = "";
      }
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
