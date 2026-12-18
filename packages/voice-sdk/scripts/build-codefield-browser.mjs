/**
 * Build the single-file Codefield provider bundle.
 *
 * The output is one browser ESM file with no private Lyra imports. It loads the
 * Whisper runtime from a public CDN, registers through `window.CodefieldVoice`
 * and is published under a versioned URL by the host.
 */

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const whisperSource = await readFile(join(root, "src", "input", "whisper.ts"), "utf8");
const transformersVersion = whisperSource.match(/TRANSFORMERS_VERSION = "([^"]+)"/)?.[1];
if (!transformersVersion) {
  throw new Error("Could not find TRANSFORMERS_VERSION in src/input/whisper.ts");
}
const transformersCdn = `https://cdn.jsdelivr.net/npm/@huggingface/transformers@${transformersVersion}`;
const outfile = join(root, "dist", "codefield", "lyra-codefield.js");

await mkdir(dirname(outfile), { recursive: true });

await build({
  absWorkingDir: root,
  entryPoints: [join(root, "src", "integrations", "codefield.ts")],
  outfile,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["es2022"],
  minify: true,
  sourcemap: false,
  legalComments: "none",
  banner: {
    js: `/*! @lyra/voice ${pkg.version} | Codefield recognition provider | MIT */`,
  },
  logLevel: "warning",
});

const bytes = await readFile(outfile);
const sha256 = createHash("sha256").update(bytes).digest("hex");
await writeFile(join(dirname(outfile), "lyra-codefield.js.sha256"), `${sha256}  lyra-codefield.js\n`);
await writeFile(
  join(dirname(outfile), "manifest.json"),
  `${JSON.stringify(
    {
      name: pkg.name,
      version: pkg.version,
      provider: "codefield",
      // The host contract is separate from the package version. A breaking
      // host change must bump this number, not only the package version.
      contract: 1,
      entry: "lyra-codefield.js",
      format: "esm",
      // There are no private Lyra imports. The Whisper runtime is a public
      // CDN load, declared here so a host can audit or pin it.
      privateImports: false,
      externalImports: [transformersCdn],
      exports: [
        "CODEFIELD_PROVIDER_ID",
        "CODEFIELD_PROVIDER_PRIORITY",
        "createCodefieldProvider",
        "registerCodefieldProvider",
      ],
      sha256,
      bytes: bytes.length,
    },
    null,
    2,
  )}\n`,
);

console.log(
  `Built ${pkg.name}@${pkg.version} Codefield bundle: ${(bytes.length / 1024).toFixed(1)} KiB, sha256 ${sha256}`,
);
