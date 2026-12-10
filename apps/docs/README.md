# Lyra docs site

A small, single-page adoption kit for Lyra v1.1. It covers a five-minute quickstart, the plain TypeScript / React / Next.js starters, command notes and first-run troubleshooting.

The site is a preview and is not deployed. It links to the live playground for the public demo.

## Run it

From the repo root:

```bash
bun install
bun run --cwd packages/voice-sdk build
bun run --cwd apps/docs dev
```

Open `http://127.0.0.1:5188`.

## Build it

```bash
bun run --cwd apps/docs build
```

The output is in `apps/docs/dist`.

## Scope

- The quickstart is the plain TypeScript starter path.
- The npm install path is behind a "after publish" note.
- The starter code in the page is a snapshot. The runnable source is under `examples/`.
- The page has no analytics, forms, search or external fonts.
