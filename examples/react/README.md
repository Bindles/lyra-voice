# React starter

A Vite + React app that runs one voice command: **“make it blue”**. Say it, or type it and press **Run command**.

## Run it

From the repo root:

```bash
bun install
bun run --cwd packages/voice-sdk build
bun run --cwd examples/react dev
```

Open `http://127.0.0.1:5186`.

## How it is wired

- `VoiceProvider` owns the session.
- The command list and the config are memoized. The provider reads the config once when it mounts; a later object does not rewire the session.
- `useVoice()` gives the UI the state, the toggle and the typed dispatch.
- `useVoiceStatus()` and `useVoiceLive()` show the engine state and the live transcript.
- The UI is headless: no `<VoiceDock />` and no SDK stylesheet.

The command:

```tsx
const commands = useMemo<CommandDefinition[]>(
  () => [
    {
      id: "blue",
      phrases: ["make it blue", "turn it blue", "go blue"],
      run: () => setColor("blue"),
    },
  ],
  [],
);
```

The typed fallback:

```tsx
await dispatch("make it blue", { source: "typed", commandsOnly: true });
```

The first mic press downloads Whisper tiny (about 40 MB) once. If the mic is blocked, the typed path still works.
