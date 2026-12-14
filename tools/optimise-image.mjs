#!/usr/bin/env node
/**
 * Turn one generated PNG into the two WebP files a page serves (800 and 1600 px wide), under public/images/.
 *
 *   node tools/optimise-image.mjs <input.png> <page-slug> <descriptive-file-name>
 *   e.g. node tools/optimise-image.mjs /tmp/flow.png docs/quickstart html-form-to-inbox-flow
 *
 * Prints the paths and the intrinsic size to put on the <img> (width/height stop layout shift).
 * sharp comes from the lockfile (Astro's dependency), so this adds no package.
 */
import { createRequire } from "node:module";
import { mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pnpm = join(root, "node_modules/.pnpm");
const dir = readdirSync(pnpm).filter((d) => d.startsWith("sharp@")).sort().pop();
if (!dir) throw new Error("sharp not found in node_modules/.pnpm");
const sharp = createRequire(import.meta.url)(join(pnpm, dir, "node_modules/sharp"));

const [input, slug, name] = process.argv.slice(2);
if (!input || !slug || !name || !/^[a-z0-9-]+$/.test(name) || !/^[a-z0-9/-]+$/.test(slug)) {
  console.error("usage: optimise-image.mjs <input.png> <page-slug> <kebab-case-name>");
  process.exit(1);
}
const outDir = join(root, "public/images", slug);
mkdirSync(outDir, { recursive: true });
const meta = await sharp(input).metadata();
const out = {};
for (const w of [800, 1600]) {
  const file = join(outDir, `${name}-${w}.webp`);
  const info = await sharp(input).resize({ width: Math.min(w, meta.width) }).webp({ quality: 78, effort: 6 }).toFile(file);
  out[w] = { src: `/images/${slug}/${name}-${w}.webp`, width: info.width, height: info.height, kb: Math.round(info.size / 1024) };
}
console.log(JSON.stringify(out));
