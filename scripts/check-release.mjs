/**
 * Release metadata check.
 *
 * Keep the package version, workspace lockfile, changelog and public status line
 * in step before a publish. Run it from the root:
 *
 *   bun run check:release
 */

import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const pkg = JSON.parse(readFileSync(join(root, "packages/voice-sdk/package.json"), "utf8"));
const lock = readFileSync(join(root, "bun.lock"), "utf8");
const changelog = readFileSync(join(root, "CHANGELOG.md"), "utf8");
const readme = readFileSync(join(root, "README.md"), "utf8");
const versionSource = readFileSync(join(root, "packages/voice-sdk/src/version.ts"), "utf8");

function fail(message) {
  console.error(`FAIL ${message}`);
  process.exit(1);
}

const lockVersion = lock.match(
  /"packages\/voice-sdk":\s*\{[\s\S]*?"version":\s*"([^"]+)"/,
)?.[1];

if (!lockVersion) fail("packages/voice-sdk is missing from bun.lock");
if (lockVersion !== pkg.version) {
  fail(`bun.lock has ${lockVersion}, package.json has ${pkg.version}`);
}
if (!changelog.includes(`## [${pkg.version}] — `)) {
  fail(`CHANGELOG.md has no ${pkg.version} heading`);
}
if (!readme.includes(`\`${pkg.version}\``)) {
  fail(`README.md status does not mention ${pkg.version}`);
}
if (!versionSource.includes(`"${pkg.version}"`)) {
  fail(`src/version.ts does not mention ${pkg.version}`);
}

console.log(`PASS release metadata @lyra/voice@${pkg.version}`);
