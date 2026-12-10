import { afterEach, describe, expect, it, vi } from "vitest";
import { createVoice, type VoiceSession } from "../src/core/session";
import { parseConfirmationAnswer } from "../src/core/confirmation";
import { createMockRecognition, createMockSynthesis } from "../src/testing/mock";
import type { CommandDefinition, ConfirmationEvent, VoiceConfig } from "../src/types";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const sessions: VoiceSession[] = [];

function harness(config: Partial<VoiceConfig> = {}) {
  const recognition = createMockRecognition();
  const synthesis = createMockSynthesis();
  const calls: string[] = [];
  const commands: CommandDefinition[] = [
    {
      id: "delete",
      phrases: ["delete line {line:number}"],
      async run({ slots, voice }) {
        calls.push("ask:delete");
        if (!(await voice.confirm(`Delete line ${slots.line}?`))) return;
        calls.push(`delete:${slots.line}`);
      },
    },
    {
      id: "send",
      phrases: ["send it"],
      async run({ voice }) {
        calls.push("ask:send");
        if (!(await voice.confirm("Send the message?"))) return;
        calls.push("send");
      },
    },
    {
      id: "overwrite",
      phrases: ["overwrite file"],
      async run({ voice }) {
        calls.push("ask:overwrite");
        if (!(await voice.confirm("Overwrite the file?"))) return;
        calls.push("overwrite");
      },
    },
    {
      id: "run",
      phrases: ["run the code"],
      run: () => {
        calls.push("run");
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
  return { voice, recognition, synthesis, calls };
}

async function waitFor(predicate: () => boolean, timeoutMs = 1_000): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error("timed out waiting for the check");
    await sleep(5);
  }
}

function record(voice: VoiceSession): ConfirmationEvent[] {
  const events: ConfirmationEvent[] = [];
  voice.on("confirmation", (event) => events.push(event));
  return events;
}

afterEach(() => {
  for (const session of sessions.splice(0)) session.dispose();
});

describe("confirmation answers", () => {
  it("parses clear yes and no answers, and rejects anything else", () => {
    expect(parseConfirmationAnswer("yes")).toBe(true);
    expect(parseConfirmationAnswer("Yeah, please.")).toBe(true);
    expect(parseConfirmationAnswer("go ahead")).toBe(true);
    expect(parseConfirmationAnswer("do it")).toBe(true);
    expect(parseConfirmationAnswer("no")).toBe(false);
    expect(parseConfirmationAnswer("nope, cancel")).toBe(false);
    expect(parseConfirmationAnswer("never mind")).toBe(false);
    // Contractions are negatives, never an action phrase hiding inside one.
    expect(parseConfirmationAnswer("don't delete it")).toBe(false);
    expect(parseConfirmationAnswer("I can't do it")).toBe(false);
    expect(parseConfirmationAnswer("won't send it")).toBe(false);
    expect(parseConfirmationAnswer("sure, don't")).toBe(false);
    expect(parseConfirmationAnswer("don't")).toBe(false);
    // A no anywhere wins: "yes, no" cannot confirm a delete.
    expect(parseConfirmationAnswer("yes, no")).toBe(false);
    expect(parseConfirmationAnswer("maybe")).toBeNull();
    expect(parseConfirmationAnswer("")).toBeNull();
  });

  it("resolves a typed yes and runs the guarded action", async () => {
    const { voice, calls } = harness();
    const events = record(voice);

    const turn = voice.dispatch("delete line four");
    await waitFor(() => voice.pendingConfirmation !== null);
    expect(voice.pendingConfirmation).toMatchObject({
      question: "Delete line 4?",
      timeoutMs: 10_000,
    });

    const answer = await voice.dispatch("yes", { source: "typed" });
    expect(answer).toMatchObject({ kind: "ignored", reason: "confirmation confirmed" });
    await expect(turn).resolves.toMatchObject({ kind: "command", commandId: "delete" });

    expect(calls).toEqual(["ask:delete", "delete:4"]);
    expect(events.map((event) => event.state)).toEqual(["pending", "confirmed"]);
    expect(events.at(-1)).toMatchObject({ answer: true, transcript: "yes", source: "typed" });
    expect(voice.pendingConfirmation).toBeNull();
  });

  it("resolves a typed no and leaves the action untouched", async () => {
    const { voice, calls } = harness();
    const events = record(voice);

    const turn = voice.dispatch("delete line four");
    await waitFor(() => voice.pendingConfirmation !== null);
    await voice.dispatch("no", { source: "typed" });
    await turn;

    expect(calls).toEqual(["ask:delete"]);
    expect(events.at(-1)).toMatchObject({ state: "denied", answer: false });
  });

  it("accepts a spoken yes while the command waits", async () => {
    const { voice, recognition, calls } = harness();
    const events = record(voice);

    voice.start();
    recognition.emit("delete line four", { final: true });
    await waitFor(() => voice.pendingConfirmation !== null);
    recognition.emit("yes", { final: true });
    await waitFor(() => calls.includes("delete:4"));

    expect(calls).toEqual(["ask:delete", "delete:4"]);
    expect(events.at(-1)).toMatchObject({ state: "confirmed", source: "speech" });
    expect(voice.pendingConfirmation).toBeNull();
  });

  it("accepts a spoken no", async () => {
    const { voice, recognition, calls } = harness();
    const events = record(voice);

    voice.start();
    recognition.emit("delete line four", { final: true });
    await waitFor(() => voice.pendingConfirmation !== null);
    recognition.emit("no", { final: true });
    await waitFor(() => voice.pendingConfirmation === null);

    expect(calls).toEqual(["ask:delete"]);
    expect(events.at(-1)).toMatchObject({ state: "denied", answer: false });
  });

  it("does not run another command while a check is open", async () => {
    const { voice, recognition, calls } = harness();

    const turn = voice.dispatch("delete line four");
    await waitFor(() => voice.pendingConfirmation !== null);

    const typed = await voice.dispatch("run the code", { source: "typed" });
    expect(typed).toMatchObject({ kind: "ignored", reason: "awaiting confirmation" });

    voice.start();
    recognition.emit("run the code", { final: true });
    await sleep(30);
    expect(calls).toEqual(["ask:delete"]);

    expect(voice.cancelConfirmation()).toBe(true);
    await turn;
    expect(voice.cancelConfirmation()).toBe(false);
  });

  it("gates overwrite with a confirmed and a denied answer", async () => {
    const { voice, calls } = harness();

    const first = voice.dispatch("overwrite file");
    await waitFor(() => voice.pendingConfirmation !== null);
    expect(voice.pendingConfirmation?.question).toBe("Overwrite the file?");
    await voice.dispatch("yes", { source: "typed" });
    await first;
    expect(calls).toEqual(["ask:overwrite", "overwrite"]);

    const second = voice.dispatch("overwrite file");
    await waitFor(() => voice.pendingConfirmation !== null);
    await voice.dispatch("no", { source: "typed" });
    await second;
    expect(calls).toEqual(["ask:overwrite", "overwrite", "ask:overwrite"]);
  });

  it("cancels a delete on a negative contraction", async () => {
    const { voice, calls } = harness();

    const turn = voice.dispatch("delete line four");
    await waitFor(() => voice.pendingConfirmation !== null);
    await voice.dispatch("don't delete it", { source: "typed" });
    await turn;

    expect(calls).toEqual(["ask:delete"]);
  });

  it("does not accept the assistant's own yes as an answer", async () => {
    const { voice, recognition, calls } = harness();

    await voice.speak("Yes, I can do that.");
    voice.start();
    recognition.emit("delete line four", { final: true });
    await waitFor(() => voice.pendingConfirmation !== null);

    recognition.emit("yes", { final: true });
    await sleep(40);

    expect(voice.pendingConfirmation).not.toBeNull();
    expect(calls).toEqual(["ask:delete"]);
    voice.cancelConfirmation();
  });
});

describe("confirmation safety", () => {
  it("times out as no", async () => {
    const { voice, calls } = harness({ confirmationTimeoutMs: 25 });
    const events = record(voice);

    const turn = voice.dispatch("send it");
    await waitFor(() => voice.pendingConfirmation !== null);
    await turn;

    expect(calls).toEqual(["ask:send"]);
    expect(events.at(-1)).toMatchObject({ state: "timeout", answer: false, reason: "timeout" });
    expect(voice.pendingConfirmation).toBeNull();
  });

  it("honours a per-check timeout", async () => {
    const { voice } = harness();
    const events = record(voice);
    await expect(voice.confirm("Send the message?", { timeoutMs: 15 })).resolves.toBe(false);
    expect(events.at(-1)).toMatchObject({ state: "timeout", answer: false });
  });

  it("resolves false when the session stops or cancels", async () => {
    const { voice } = harness();
    const events = record(voice);

    const stopped = voice.confirm("Send the message?", { timeoutMs: 5_000 });
    voice.stop();
    await expect(stopped).resolves.toBe(false);
    expect(events.at(-1)).toMatchObject({ state: "cancelled", reason: "stopped" });

    const cancelled = voice.confirm("Overwrite the file?", { timeoutMs: 5_000 });
    voice.cancel();
    await expect(cancelled).resolves.toBe(false);
    expect(events.at(-1)).toMatchObject({ state: "cancelled", reason: "cancelled" });
  });

  it("resolves false when aborted or replaced", async () => {
    const { voice } = harness();
    const events = record(voice);

    const controller = new AbortController();
    const aborted = voice.confirm("Send the message?", {
      timeoutMs: 5_000,
      signal: controller.signal,
    });
    controller.abort();
    await expect(aborted).resolves.toBe(false);
    expect(events.at(-1)).toMatchObject({ state: "cancelled", reason: "aborted" });

    const first = voice.confirm("Delete line 4?", { timeoutMs: 5_000 });
    const second = voice.confirm("Overwrite the file?", { timeoutMs: 5_000 });
    await expect(first).resolves.toBe(false);
    expect(events.map((event) => event.state)).toEqual([
      "pending",
      "cancelled",
      "pending",
      "cancelled",
      "pending",
    ]);
    expect(events.at(-2)).toMatchObject({ state: "cancelled", reason: "replaced" });
    expect(events.at(-1)?.question).toBe("Overwrite the file?");

    expect(voice.cancelConfirmation()).toBe(true);
    await expect(second).resolves.toBe(false);
  });

  it("resolves false when the session is disposed", async () => {
    const { voice } = harness();
    const check = voice.confirm("Send the message?", { timeoutMs: 5_000 });
    voice.dispose();
    await expect(check).resolves.toBe(false);
  });

  it("leaves no timer when a pending listener cancels immediately", async () => {
    const { voice } = harness();
    vi.useFakeTimers();
    try {
      const off = voice.on("confirmation", (event) => {
        if (event.state === "pending") voice.cancelConfirmation("listener");
      });
      const check = voice.confirm("Delete line 4?", { timeoutMs: 5_000 });
      off();
      expect(vi.getTimerCount()).toBe(0);
      await expect(check).resolves.toBe(false);
      expect(voice.pendingConfirmation).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
