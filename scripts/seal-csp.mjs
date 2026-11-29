/** Authorize only emitted inline scripts, preserving static pages and offline hydration. */
import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

const buildRoot = path.resolve(".next");
const appRoot = path.join(buildRoot, "server", "app");
const hashes = new Set();
for (const entry of await readdir(appRoot, { recursive: true })) {
  if (!entry.endsWith(".html")) continue;
  const html = await readFile(path.join(appRoot, entry), "utf8");
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\bsrc\s*=/i.test(match[1]) || !match[2]) continue;
    hashes.add(`'sha256-${createHash("sha256").update(match[2]).digest("base64")}'`);
  }
}
if (!hashes.size)
  throw new Error("No static script hashes found; refusing an unverified CSP build");
const manifestPath = path.join(buildRoot, "routes-manifest.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
let updated = 0;
for (const route of manifest.headers) {
  for (const header of route.headers) {
    if (header.key.toLowerCase() !== "content-security-policy") continue;
    header.value = header.value.replace(
      /script-src[^;]*/,
      `script-src 'self' ${[...hashes].sort().join(" ")}`,
    );
    updated += 1;
  }
}
if (!updated) throw new Error("Next header manifest changed; CSP sealing requires review");
await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
console.log(
  `CSP sealed with ${hashes.size} static script hashes; no request-time rendering added.`,
);
