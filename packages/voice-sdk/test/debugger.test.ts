import { afterEach, describe, expect, it } from "vitest";
import { createVoice, type VoiceSession } from "../src/core/session";
import { createVoiceDebugger } from "../src/debug/debugger";
import { createMockRecognition, createMockSynthesis } from "../src/testing/mock";
import type { CommandDefinition, VoiceConfig, VoiceDebugger } from "../src/types";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const sessions: VoiceSession[] = [];
const debuggers: VoiceDebugger[] = [];

function harness(config: Partial<VoiceConfig> = {}) {
  const recognition = createMockRecognition();
  const synthesis = createMockSynthesis();
  const calls: string[] = [];
  const commands: CommandDefinition[] = [
    {
      id: "go",
      phrases: ["go to line {line:number}"],
      run: ({ slots }) => {
        calls.push(`go:${slots.line}`);
      },
    },
    {
      id: "run",
      phrases: ["run the code"],
      run: () => {
        calls.push("run");
      },
    },
    {
      id: "hidden",
      phrases: ["go to line"],
      when: () => false,
      run: () => {
        calls.push("hidden");
      },
    },
    {
      id: "clear",
      phrases: ["clear console"],
      run: () => {
        calls.push("clear");
      },
    },
    {
      id: "delete",
      phrases: ["delete line {line:number}"],
      async run({ voice }) {
        calls.push("ask:delete");
        if (await voice.confirm("Delete the line?", { timeoutMs: 5_000 })) calls.push("delete");
      },
    },
  ];

  const voice = createVoice({
    recognition,
    synthesis,
    vad: false,
    storage: false,
    autoSubmitMs: 10,
    commands,
    ...config,
  });
  sessions.push(voice);

  const debug = createVoiceDebugger(voice);
  debuggers.push(debug);
  return { voice, recognition, calls, debug };
}

async function waitFor(predicate: () => boolean, timeoutMs = 1_000): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error("timed out waiting for a debug turn");
    await sleep(5);
  }
}

afterEach(() => {
  for (const debug of debuggers.splice(0)) debug.dispose();
  for (const session of sessions.splice(0)) session.dispose();
});

describe("voice debugger", () => {
  it("captures the transcript, candidates, reasons and timing", async () => {
    const { voice, debug } = harness();

    await voice.dispatch("go to line twelve", { source: "typed" });
    const turn = debug.entries[0]!;

    expect(turn.transcript).toBe("go to line twelve");
    expect(turn.source).toBe("typed");
    expect(turn.winnerId).toBe("go");
    expect(turn.result).toMatchObject({ kind: "command", commandId: "go", slots: { line: "12" } });
    expect(turn.timing.queuedMs).toBe(0);
    expect(turn.timing.matchMs).toBeGreaterThanOrEqual(0);
    expect(turn.timing.confirmationMs).toBe(0);
    expect(turn.timing.runMs).toBeGreaterThanOrEqual(0);
    expect(turn.timing.totalMs).toBeGreaterThanOrEqual(0);
    expect(turn.candidates.find((candidate) => candidate.id === "go")).toMatchObject({
      status: "winner",
      phrase: "go to line {line:number}",
      slots: { line: "12" },
    });
    expect(turn.candidates.find((candidate) => candidate.id === "hidden")?.status).toBe("gated");
    expect(turn.candidates.find((candidate) => candidate.id === "clear")?.status).toBe("unmatched");
    expect(turn.explanation).toContain("go won");
  });

  it("captures a spoken turn and its wait time", async () => {
    const { voice, recognition, debug } = harness();

    voice.start();
    recognition.emit("run the code", { final: true });
    await waitFor(() => debug.entries.length === 1);
    const turn = debug.entries[0]!;

    expect(turn.source).toBe("speech");
    expect(turn.winnerId).toBe("run");
    expect(turn.timing.queuedMs).toBeGreaterThanOrEqual(0);
  });

  it("explains that no command passed the threshold", async () => {
    const { voice, debug } = harness({ commandThreshold: 0.99 });

    const result = await voice.dispatch("go to line twelve", { source: "typed" });
    const turn = debug.entries[0]!;

    expect(result.kind).toBe("dictation");
    expect(turn.winnerId).toBeUndefined();
    expect(turn.explanation).toMatch(
      /^No command passed the 0\.99 threshold\. Best: go at 0\.\d+\.$/,
    );
    expect(turn.candidates.find((candidate) => candidate.id === "go")?.status).toBe(
      "below-threshold",
    );
  });

  it("records turns and replays them through dispatch", async () => {
    const { voice, calls, debug } = harness();

    debug.startRecording();
    await voice.dispatch("run the code", { source: "typed" });
    debug.stopRecording();

    expect(debug.recording).toBe(false);
    expect(debug.recorded).toHaveLength(1);
    expect(debug.recorded[0]).toMatchObject({ transcript: "run the code", source: "typed" });

    const runsBefore = calls.filter((call) => call === "run").length;
    const results = await debug.replay();

    expect(results[0]).toMatchObject({ kind: "command", commandId: "run" });
    expect(calls.filter((call) => call === "run")).toHaveLength(runsBefore + 1);
    expect(debug.recorded).toHaveLength(1);
    expect(debug.entries[0]?.replayed).toBe(true);
    expect(debug.entries[1]?.replayed).toBeUndefined();
  });

  it("replays a fixture without recording it", async () => {
    const { calls, debug } = harness();

    const results = await debug.replay([{ transcript: "go to line twelve", source: "speech" }]);

    expect(results[0]).toMatchObject({ kind: "command", commandId: "go" });
    expect(calls).toEqual(["go:12"]);
    expect(debug.recorded).toEqual([]);
    expect(debug.entries[0]?.replayed).toBe(true);
    expect(debug.entries[0]?.source).toBe("speech");
    expect(debug.entries[0]?.timing.queuedMs).toBe(0);
  });

  it("repeats a recorded yes on replay", async () => {
    const { voice, calls, debug } = harness();
    debug.startRecording();

    const turn = voice.dispatch("delete line four", { source: "typed" });
    await waitFor(() => voice.pendingConfirmation !== null);
    await sleep(30);
    await voice.dispatch("yes", { source: "typed" });
    await turn;

    const recordedTurn = debug.entries[0]!;
    expect(recordedTurn.confirmations).toHaveLength(1);
    expect(recordedTurn.confirmations[0]).toMatchObject({
      question: "Delete the line?",
      answer: true,
      state: "confirmed",
    });
    expect(recordedTurn.timing.confirmationMs).toBeGreaterThanOrEqual(20);
    expect(recordedTurn.timing.totalMs).toBeGreaterThanOrEqual(
      recordedTurn.timing.confirmationMs,
    );
    // The command has no work after the answer, so the wait stays out of runMs.
    expect(recordedTurn.timing.runMs).toBeLessThan(20);
    expect(calls).toEqual(["ask:delete", "delete"]);
    expect(debug.recorded).toHaveLength(1);

    // Recording stays on: replay must not add the replay itself to the fixture.
    const replayed = await debug.replay();

    expect(replayed[0]).toMatchObject({ kind: "command", commandId: "delete" });
    expect(calls).toEqual(["ask:delete", "delete", "ask:delete", "delete"]);
    expect(debug.recorded).toHaveLength(1);
    expect(debug.entries[0]?.replayed).toBe(true);
    expect(debug.entries[0]?.confirmations[0]).toMatchObject({ answer: true });
    debug.stopRecording();
  });

  it("repeats a recorded no without running the action", async () => {
    const { voice, calls, debug } = harness();
    debug.startRecording();

    const turn = voice.dispatch("delete line four", { source: "typed" });
    await waitFor(() => voice.pendingConfirmation !== null);
    await voice.dispatch("no", { source: "typed" });
    await turn;

    expect(calls).toEqual(["ask:delete"]);
    expect(debug.entries[0]?.confirmations[0]).toMatchObject({
      answer: false,
      state: "denied",
    });

    const replayed = await debug.replay();
    expect(replayed[0]).toMatchObject({ kind: "command", commandId: "delete" });
    expect(calls).toEqual(["ask:delete", "ask:delete"]);
    expect(debug.entries[0]?.confirmations[0]).toMatchObject({ answer: false });
  });

  it("denies an unanswered confirmation during replay instead of waiting", async () => {
    const { calls, debug } = harness();
    const started = Date.now();

    const results = await debug.replay([{ transcript: "delete line four", source: "typed" }]);

    expect(results[0]).toMatchObject({ kind: "command", commandId: "delete" });
    expect(calls).toEqual(["ask:delete"]);
    expect(Date.now() - started).toBeLessThan(500);
  });

  it("rejects a second replay while one is running", async () => {
    const { debug } = harness();

    const first = debug.replay([{ transcript: "run the code", source: "typed" }]);
    await expect(debug.replay()).rejects.toThrow("already running");
    await first;
  });

  it("does not answer a live confirmation during replay", async () => {
    const { voice, calls, debug } = harness();
    const live = voice.dispatch("delete line four", { source: "typed" });
    await waitFor(() => voice.pendingConfirmation !== null);

    await expect(
      debug.replay([{ transcript: "yes", source: "typed" }]),
    ).rejects.toThrow("confirmation");

    await voice.dispatch("no", { source: "typed" });
    await live;
    expect(calls).toEqual(["ask:delete"]);
  });

  it("blocks replay while the microphone is listening", async () => {
    const { voice, debug } = harness();
    voice.start();
    expect(voice.listening).toBe(true);

    await expect(
      debug.replay([{ transcript: "run the code", source: "typed" }]),
    ).rejects.toThrow("microphone");
    voice.stop();
  });

  it("blocks replay while the assistant is speaking", async () => {
    const synthesis = createMockSynthesis({ delayMs: 1_000 });
    const { voice, debug } = harness({ synthesis });
    const speaking = voice.speak("hello");
    await waitFor(() => voice.getState() === "speaking");

    await expect(
      debug.replay([{ transcript: "run the code", source: "typed" }]),
    ).rejects.toThrow("speaking");

    voice.stopSpeaking();
    await speaking;
  });

  it("records commandsOnly so replay keeps the same route", async () => {
    const { voice, debug } = harness();
    debug.startRecording();

    const result = await voice.dispatch("make me a sandwich", {
      source: "typed",
      commandsOnly: true,
    });
    expect(result.kind).toBe("ignored");
    expect(debug.entries[0]?.commandsOnly).toBe(true);
    debug.stopRecording();

    const replayed = await debug.replay();
    expect(replayed[0]).toMatchObject({ kind: "ignored", reason: "no matching command" });
    expect(debug.entries[0]?.commandsOnly).toBe(true);
  });

  it("clears history and stops listening after dispose", async () => {
    const { voice, debug } = harness();

    debug.startRecording();
    await voice.dispatch("run the code", { source: "typed" });
    expect(debug.entries).toHaveLength(1);
    expect(debug.recorded).toHaveLength(1);

    debug.clear();
    expect(debug.entries).toEqual([]);
    expect(debug.recorded).toEqual([]);

    debug.dispose();
    await voice.dispatch("run the code", { source: "typed" });
    expect(debug.entries).toEqual([]);
  });

  it("gives useSyncExternalStore a new snapshot for every change", async () => {
    const { voice, debug } = harness();
    const first = debug.getSnapshot();

    await voice.dispatch("run the code", { source: "typed" });
    const second = debug.getSnapshot();

    expect(second).not.toBe(first);
    expect(second.entries).toBe(debug.entries);
    expect(second.entries).toHaveLength(1);
  });
});
