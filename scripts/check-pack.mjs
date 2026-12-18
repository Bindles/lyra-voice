/**
 * Packed-consumer check.
 *
 * `npm pack` the SDK, extract the tarball into a throwaway consumer, then prove
 * what a repo build cannot: the `exports` map resolves, the React entry finds
 * its peer, the published types compile, and the Codefield bundle travels with
 * a matching hash and manifest. No network and no extra dependencies: the
 * tarball is extracted with `tar`, and React comes from the workspace's
 * node_modules.
 *
 *   node scripts/check-pack.mjs
 */

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";

const root = resolve(import.meta.dirname, "..");
const pkg = join(root, "packages/voice-sdk");
const tsc = join(root, "node_modules/typescript/bin/tsc");

// npm is laid out differently per platform. Windows keeps npm-cli.js next to the
// Node binary and needs Node to run it (a `.cmd` shim breaks on spaces in the
// install path). Linux and macOS put an `npm` executable on PATH. Never assume
// the Windows path exists; take the path from npm itself when available.
const npmCli =
  [process.env.npm_execpath, join(dirname(process.execPath), "node_modules/npm/bin/npm-cli.js")].find(
    (path) => Boolean(path) && path.endsWith("npm-cli.js") && existsSync(path),
  ) ?? null;
const npm =
  process.platform === "win32"
    ? { command: process.execPath, args: npmCli ? [npmCli] : [] }
    : { command: "npm", args: [] };

function run(command, args, cwd) {
  return execFileSync(command, args, {
    cwd,
    encoding: "utf8",
    // No shell: every argument is passed as-is, including Windows paths.
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function fail(message) {
  throw new Error(message);
}

// Keep the scratch tree inside the repo so `tar` only sees relative paths; Git's
// tar treats a Windows drive letter as a remote host.
const work = join(root, "node_modules/.cache/pack-check");
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
try {
  if (!existsSync(tsc)) fail(`TypeScript not found at ${tsc}`);
  // Only the Windows branch needs the resolved CLI file; POSIX uses `npm` on PATH.
  if (process.platform === "win32" && !npmCli) {
    fail("npm CLI not found. Run this through npm, or use a Node install that ships npm.");
  }

  const tarballs = join(work, "tarballs");
  mkdirSync(tarballs);
  try {
    run(npm.command, [...npm.args, "pack", "--pack-destination", tarballs, "--silent"], pkg);
  } catch (error) {
    if (error?.code === "ENOENT") fail("npm was not found on PATH. Install Node.js with npm and retry.");
    throw error;
  }
  const tarball = readdirSync(tarballs).find((name) => name.endsWith(".tgz"));
  if (!tarball) fail("npm pack produced no tarball");

  mkdirSync(join(work, "stage"));
  run("tar", ["-xzf", `tarballs/${tarball}`, "-C", "stage"], work);

  const consumer = join(work, "consumer");
  const installed = join(consumer, "node_modules/@lyra/voice");
  mkdirSync(installed, { recursive: true });
  cpSync(join(work, "stage/package"), installed, { recursive: true });

  // The Codefield browser entry is part of the published package, not only the
  // repo build. This check owns packaging: the file is present, it matches its
  // manifest, and the manifest is not stale. The host artifact tests own the
  // provider contract itself.
  const codefieldBundle = join(installed, "dist/codefield/lyra-codefield.js");
  const codefieldManifestPath = join(installed, "dist/codefield/manifest.json");
  if (!existsSync(codefieldBundle) || !existsSync(codefieldManifestPath)) {
    fail("Codefield provider bundle or manifest is missing from the package");
  }
  const codefieldManifest = JSON.parse(readFileSync(codefieldManifestPath, "utf8"));
  const sdkPackage = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8"));
  const codefieldDigest = createHash("sha256").update(readFileSync(codefieldBundle)).digest("hex");
  if (codefieldManifest.sha256 !== codefieldDigest) {
    fail("Codefield provider manifest hash does not match the bundled file");
  }
  if (codefieldManifest.version !== sdkPackage.version) {
    fail("Codefield provider manifest version does not match package.json");
  }

  // Bun hoists workspace dependencies to the root and keeps only conflicts
  // local, so accept either layout instead of assuming where React landed.
  for (const [name, candidates] of [
    ["react", [join(pkg, "node_modules/react"), join(root, "node_modules/react")]],
    [
      "@types/react",
      [join(pkg, "node_modules/@types/react"), join(root, "node_modules/@types/react")],
    ],
  ]) {
    const target = candidates.find(existsSync);
    if (!target) fail(`${name} is missing; install the SDK dev dependencies`);
    const link = join(consumer, "node_modules", name);
    mkdirSync(join(link, ".."), { recursive: true });
    symlinkSync(target, link, process.platform === "win32" ? "junction" : "dir");
  }

  writeFileSync(
    join(consumer, "runtime.mjs"),
    `import { createVoice, createVoiceCoder, createVoiceDebugger } from "@lyra/voice";
import { createCodefieldProvider } from "@lyra/voice/codefield";
import { VoiceDock, VoiceDebugPanel } from "@lyra/voice/react";
const css = import.meta.resolve("@lyra/voice/styles.css");
const debugCss = import.meta.resolve("@lyra/voice/debug.css");
const codefieldEntry = import.meta.resolve("@lyra/voice/codefield");
if (typeof createVoice !== "function") throw new Error("createVoice missing");
if (typeof createVoiceCoder !== "function") throw new Error("createVoiceCoder missing");
if (typeof createVoiceDebugger !== "function") throw new Error("createVoiceDebugger missing");
if (typeof createCodefieldProvider !== "function") throw new Error("createCodefieldProvider missing");
if (typeof VoiceDock !== "function") throw new Error("VoiceDock missing");
if (typeof VoiceDebugPanel !== "function") throw new Error("VoiceDebugPanel missing");
if (!css.endsWith("dist/react/styles.css")) throw new Error(\`unexpected css target: \${css}\`);
if (!debugCss.endsWith("dist/react/debug.css")) throw new Error(\`unexpected debug css target: \${debugCss}\`);
if (!codefieldEntry.endsWith("dist/codefield/lyra-codefield.js")) throw new Error(\`unexpected codefield target: \${codefieldEntry}\`);
console.log("runtime ok", css, debugCss, codefieldEntry);
`,
  );

  writeFileSync(
    join(consumer, "consumer.ts"),
    `import { createVoice, createVoiceCoder, createVoiceDebugger, type BuildState, type VoiceDebugTurn } from "@lyra/voice";
import { createCodefieldProvider } from "@lyra/voice/codefield";
import { VoiceDock, VoiceDebugPanel } from "@lyra/voice/react";
declare const state: BuildState;
declare const turn: VoiceDebugTurn;
const voice = createVoice({ commands: [] });
const debug = createVoiceDebugger(voice);
void voice;
void debug;
void createVoiceCoder;
void createCodefieldProvider;
void state;
void turn;
void VoiceDock;
void VoiceDebugPanel;
`,
  );

  writeFileSync(
    join(consumer, "tsconfig.json"),
    JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "Bundler",
          jsx: "react-jsx",
          strict: true,
          noEmit: true,
          skipLibCheck: true,
        },
        include: ["consumer.ts"],
      },
      null,
      2,
    ),
  );

  const runtime = run(process.execPath, ["runtime.mjs"], consumer).trim();
  const types = run(process.execPath, [tsc, "-p", "tsconfig.json"], consumer).trim();
  console.log(`PASS packed consumer · ${tarball} · ${runtime.split("\n")[0]}`);
  if (types) console.log(types);
} finally {
  rmSync(work, { recursive: true, force: true });
}
