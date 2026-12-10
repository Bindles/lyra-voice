import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import type { CommandDefinition, VoiceConfig } from "@lyra/voice";
import { VoiceDebugPanel, VoiceProvider, useVoice } from "@lyra/voice/react";
import "@lyra/voice/styles.css";
import "@lyra/voice/debug.css";

const commands: CommandDefinition[] = [
  {
    id: "delete",
    label: "Delete line",
    phrases: ["delete line {line:number}"],
    priority: 5,
    async run({ voice }) {
      await voice.confirm("Delete the line?", { timeoutMs: 5_000 });
    },
  },
  {
    id: "archive",
    label: "Archive line",
    phrases: ["delete line {line:number}"],
    run: () => {},
  },
  {
    id: "bulk",
    label: "Bulk delete",
    phrases: ["delete line {line:number}"],
    when: () => false,
    run: () => {},
  },
  { id: "run", label: "Run", phrases: ["run the code"], run: () => {} },
  { id: "clear", label: "Clear", phrases: ["clear console"], run: () => {} },
];

const config: VoiceConfig = {
  recognition: false,
  synthesis: false,
  vad: false,
  storage: false,
  commands,
  commandThreshold: 0.7,
};

function Seed() {
  const { voice } = useVoice();

  useEffect(() => {
    let cancelled = false;
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    void (async () => {
      await wait(120);
      if (cancelled) return;
      const turn = voice.dispatch("delete line 7", { source: "typed" });
      for (let i = 0; i < 40 && !voice.pendingConfirmation; i += 1) await wait(25);
      if (cancelled) return;
      if (voice.pendingConfirmation) await voice.dispatch("yes", { source: "typed" });
      await turn;
      if (cancelled) return;
      await voice.dispatch("make me a sandwich", {
        source: "typed",
        commandsOnly: true,
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [voice]);

  return null;
}

function App() {
  return (
    <VoiceProvider config={config}>
      <main
        style={{
          minHeight: "100vh",
          boxSizing: "border-box",
          padding: "56px 48px",
          background:
            "radial-gradient(1200px 600px at 20% 0%, #172554 0%, #0b1120 55%, #070b14 100%)",
          color: "#e5e7eb",
          fontFamily: "Inter, system-ui, sans-serif",
        }}
      >
        <p
          style={{
            margin: 0,
            color: "#67e8f9",
            fontFamily: "ui-monospace, monospace",
            fontSize: 11,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
          }}
        >
          SDK preview
        </p>
        <h1 style={{ margin: "10px 0 8px", fontSize: 34, letterSpacing: "-0.03em" }}>
          Voice debug panel
        </h1>
        <p style={{ margin: 0, maxWidth: 560, color: "#94a3b8", fontSize: 14, lineHeight: 1.6 }}>
          Two turns: a confirmed delete, then typed text that must never become dictation.
          Select either turn in the history to inspect its timing, votes and confirmation.
        </p>
      </main>
      <Seed />
      <VoiceDebugPanel defaultOpen autoRecord />
    </VoiceProvider>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
