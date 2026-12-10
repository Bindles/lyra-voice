# Plain TypeScript starter

A small Vite app that runs one voice command: **“make it blue”**. Say it, or type it and press **Run command**.

## Run it

From the repo root:

```bash
bun install
bun run --cwd packages/voice-sdk build
bun run --cwd examples/vanilla-ts dev
```

Open `http://127.0.0.1:5185`.

## What to try

1. Click **Start voice** and allow the microphone.
2. Say “make it blue” and pause. The panel turns blue.
3. Type “make it blue” and press **Run command**. The same command runs without a microphone.

The first mic press downloads Whisper tiny (about 40 MB) once. The model runs in the browser.

## Files

- `src/main.ts` builds the small UI, creates the voice session and handles the command.
- `src/style.css` has the page and panel styles.
- `package.json` uses `"@lyra/voice": "workspace:*"` until the package is published.

## Change the command

Edit the command in `src/main.ts`:

```ts
{
  id: "blue",
  phrases: ["make it blue", "turn it blue", "go blue"],
  run: ({ transcript }) => {
    // Do your app's work here.
  },
}
```

Typed commands use the same router:

```ts
await voice.dispatch("make it blue", {
  source: "typed",
  commandsOnly: true,
});
```

If the mic is blocked, the typed path still works. Read the status line for the recognition state.
