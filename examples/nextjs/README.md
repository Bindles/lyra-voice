# Next.js starter

A Next.js App Router app that runs one voice command: **“make it blue”**. Say it, or type it and press **Run command**.

## Run it

From the repo root:

```bash
bun install
bun run --cwd packages/voice-sdk build
bun run --cwd examples/nextjs dev
```

Open `http://127.0.0.1:5187`.

For a production check:

```bash
bun run --cwd examples/nextjs build
bun run --cwd examples/nextjs start
```

## Why the extra client wrapper

`app/page.tsx` is a server component. It renders the heading, the note and the `ClientOnlyDemo` boundary. `app/client-only-demo.tsx` is a client component that loads `app/voice-demo.tsx` with `next/dynamic` and `ssr: false`.

`app/voice-demo.tsx` holds `VoiceProvider`, the command and the panel. It reads browser APIs, so it must not render on the server.

`next.config.ts` adds:

```ts
transpilePackages: ["@lyra/voice"];
```

## First command

The command is the same in all three starters:

```tsx
{
  id: "blue",
  phrases: ["make it blue", "turn it blue", "go blue"],
  run: () => setColor("blue"),
}
```

The typed fallback uses `dispatch` with `commandsOnly: true`. It runs the same `run` function and needs no microphone.

The first mic press downloads Whisper tiny (about 40 MB) once. Audio stays in the browser.
